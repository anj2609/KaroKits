import { motion } from "motion/react";
import { createContext, useContext } from "react";
import type { CatalogApp, Item, Screen } from "../catalog/types";
import { useData, useNow, type LocalAdapter, type Row } from "../engine/store";
import { payApi, paymentIdIn } from "../lib/payments";

/**
 * Live runtime for every kit preview. Customer actions create real records
 * (orders, bookings, applications, requests…) in a shared store; the other sides
 * of the kit see them instantly and move them through a status flow.
 */

export type Status = "new" | "accepted" | "in-progress" | "done" | "rejected" | "cancelled";

export interface Activity extends Row {
  kind: string;
  title: string;
  emoji: string;
  meta?: string;
  amount: number;
  qty: number;
  byRole: string;
  byName: string;
  status: Status;
  note?: string;
  lines?: { title: string; emoji: string; qty: number; amount: number }[];
  history: { status: Status; at: number; by: string }[];
  /** Reference shown to people: ORD-4821, BKG-1203… */
  ref?: string;
  /** What the flow collected: date, time, address, payment, plan… */
  details?: Record<string, string>;
  rating?: number;
  review?: string;
  reason?: string;
}

export interface CartLine extends Row {
  title: string;
  emoji: string;
  meta?: string;
  amount: number;
  qty: number;
}

export interface LiveState {
  db: LocalAdapter;
  app: CatalogApp;
  role: string;
  mainRole: string;
  userName: string;
  /** Set when the app takes real payments (Payments power-up on and Razorpay connected) */
  pay?: import("../lib/payments").PaySettings;
  /** Open a full flow (checkout, booking, record detail…) inside the device */
  openFlow?: (req: { kind: string; label: string; item?: Item; note?: string; recordId?: string; fromCart?: boolean }) => void;
}

export const LiveContext = createContext<LiveState | null>(null);
export const useLive = () => useContext(LiveContext);

const NAMES = ["Priya S.", "Rahul M.", "Ananya K.", "Arjun P.", "Sneha R.", "Vikram T."];

export function userNameFor(app: CatalogApp, role: string) {
  const r = app.roles?.find((x) => x.id === role);
  if (!r || r.id === app.roles?.[0]?.id) return NAMES[app.id.length % NAMES.length];
  return `${r.name} team`;
}

/** ₹1,240 → 1240 */
export function amountOf(meta?: string) {
  const m = meta?.replace(/,/g, "").match(/₹\s?(\d+(?:\.\d+)?)\s*(k|L)?/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return Math.round(m[2]?.toLowerCase() === "k" ? n * 1000 : m[2] === "L" ? n * 100000 : n);
}
const inr = (n: number) => `₹${new Intl.NumberFormat("en-IN").format(Math.round(n))}`;

const KINDS: [RegExp, string][] = [
  [/place order|checkout|pay|buy|order/i, "Order"],
  [/book|reserve|schedule|slot/i, "Booking"],
  [/apply|hire/i, "Application"],
  [/join|rsvp|register|enrol|enroll|sign up/i, "Registration"],
  [/subscribe|upgrade|unlock/i, "Subscription"],
  [/request|quote|enquir|contact|call back|visit/i, "Request"],
  [/submit|post|publish|create|send|save|report|raise/i, "Submission"],
];
/** Labels that create a record (navigation-only labels like "View cart" don't) */
export function kindFor(label: string): string | null {
  if (/^(view|see|go|open|track|back|explore|browse|show)\b/i.test(label.trim())) return null;
  return KINDS.find(([re]) => re.test(label))?.[1] ?? null;
}
export const isAddToCart = (label: string) => /add to (cart|bag|basket)|^add\b/i.test(label.trim());
export const isCartScreen = (s: Screen) => /cart|bag|basket|checkout/i.test(`${s.name} ${s.id}`);
export const isActivityScreen = (s: Screen) => /order|booking|my |mine|history|activity|trip|ticket|application|account|profile|^me$|plans?$/i.test(`${s.name} ${s.id}`);

export function cartLines(db: LocalAdapter) {
  return db.list("cart") as CartLine[];
}

export function addToCart(db: LocalAdapter, item: Item, qty = 1) {
  const existing = cartLines(db).find((l) => l.title === item.title);
  if (existing) db.update("cart", existing.id, { qty: existing.qty + qty });
  else db.insert("cart", { title: item.title, emoji: item.emoji ?? "🛍️", meta: item.meta, amount: amountOf(item.meta), qty });
}

export function record(live: LiveState, kind: string, label: string, item?: Item, extra: Partial<Activity> = {}) {
  return live.db.insert<Activity>("activity", {
    kind,
    title: item?.title ?? label,
    emoji: item?.emoji ?? "📌",
    meta: item?.meta,
    amount: amountOf(item?.meta),
    qty: 1,
    byRole: live.role,
    byName: live.userName,
    status: "new",
    history: [{ status: "new", at: Date.now(), by: live.userName }],
    ...extra,
  });
}

export function placeCartOrder(live: LiveState) {
  const lines = cartLines(live.db);
  if (!lines.length) return null;
  const total = lines.reduce((a, l) => a + l.amount * l.qty, 0);
  const a = record(live, "Order", "Order", { title: lines.length === 1 ? lines[0].title : `${lines[0].title} + ${lines.length - 1} more`, emoji: lines[0].emoji }, {
    amount: total,
    qty: lines.reduce((a, l) => a + l.qty, 0),
    lines: lines.map((l) => ({ title: l.title, emoji: l.emoji, qty: l.qty, amount: l.amount })),
  });
  lines.forEach((l) => live.db.remove("cart", l.id));
  return a;
}

const LABEL: Record<Status, string> = { new: "New", accepted: "Accepted", "in-progress": "In progress", done: "Completed", rejected: "Declined", cancelled: "Cancelled" };
const TONE: Record<Status, string> = { new: "#2563EB", accepted: "#7C3AED", "in-progress": "#D97706", done: "#059669", rejected: "#DC2626", cancelled: "#6B7280" };

function Badge({ s }: { s: Status }) {
  return (
    <span className="lv-badge" style={{ color: TONE[s], background: `${TONE[s]}1A` }}>
      {LABEL[s]}
    </span>
  );
}

function move(live: LiveState, a: Activity, status: Status) {
  live.db.update("activity", a.id, { status, history: [...a.history, { status, at: Date.now(), by: live.userName }] });
  if (status === "rejected" || status === "cancelled") void refundActivity(live, a);
}

/**
 * A cancelled or declined order that was paid for real gets its money back automatically.
 * The note on the record says how it went. Demo payments have no payment id, so nothing happens.
 */
export async function refundActivity(live: LiveState, a: Activity) {
  const paymentId = Object.values(a.details ?? {}).map(paymentIdIn).find(Boolean);
  if (!live.pay || !paymentId) return;
  const note = (text: string) => {
    const now = (live.db.list("activity") as Activity[]).find((x) => x.id === a.id);
    if (now) live.db.update("activity", a.id, { details: { ...now.details, Refund: text } });
  };
  try {
    const r = await payApi.refund(live.pay.projectId, { paymentId });
    note(r.refunded > 0 ? `₹${r.refunded} refunded to the original payment method (3–5 days)` : "Already refunded");
  } catch (e) {
    note(`Refund didn't go through: ${(e as Error).message} Refund it from the Razorpay dashboard.`);
  }
}

function ago(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/* ---------- injected sections ---------- */

/** Live cart at the top of a Cart/Checkout screen */
export function LiveCart({ onPlaced }: { onPlaced: (label: string) => void }) {
  const live = useLive()!;
  useData(live.db);
  const lines = cartLines(live.db);
  if (!lines.length)
    return (
      <div className="lv-box lv-empty">
        <span>🛒</span>
        <div>
          <b>Your cart is empty</b>
          <div className="dv-sub">Open any item and tap “Add to cart”.</div>
        </div>
      </div>
    );
  const total = lines.reduce((a, l) => a + l.amount * l.qty, 0);
  return (
    <motion.div className="lv-box" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="lv-head">
        <b>🛒 Your cart</b>
        <span className="dv-sub">{lines.reduce((a, l) => a + l.qty, 0)} items</span>
      </div>
      {lines.map((l) => (
        <div key={l.id} className="lv-row">
          <span className="lv-emoji">{l.emoji}</span>
          <div className="lv-grow">
            <b>{l.title}</b>
            <span>{l.amount ? inr(l.amount * l.qty) : l.meta}</span>
          </div>
          <div className="lv-qty">
            <button onClick={() => (l.qty <= 1 ? live.db.remove("cart", l.id) : live.db.update("cart", l.id, { qty: l.qty - 1 }))}>−</button>
            <b>{l.qty}</b>
            <button onClick={() => live.db.update("cart", l.id, { qty: l.qty + 1 })}>+</button>
          </div>
        </div>
      ))}
      <div className="lv-total">
        <span>Total</span>
        <b>{inr(total)}</b>
      </div>
      <button className="dv-button lv-cta" onClick={() => (live.openFlow ? live.openFlow({ kind: "Order", label: "Checkout", fromCart: true }) : (placeCartOrder(live), onPlaced("Place order")))}>
        Checkout · {inr(total)}
      </button>
    </motion.div>
  );
}

/** The customer's own records, with live status */
export function MyActivity() {
  const live = useLive()!;
  useData(live.db);
  const now = useNow(20000);
  const mine = (live.db.list("activity") as Activity[]).filter((a) => a.byRole === live.role).sort((a, b) => b.createdAt - a.createdAt);
  if (!mine.length) return null;
  return (
    <motion.div className="lv-box" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="lv-head">
        <b>⚡ Your activity</b>
        <span className="dv-sub">live</span>
      </div>
      {mine.slice(0, 5).map((a) => (
        <div key={a.id} className="lv-row lv-tap" onClick={() => live.openFlow?.({ kind: "Record", label: a.kind, recordId: a.id })}>
          <span className="lv-emoji">{a.emoji}</span>
          <div className="lv-grow">
            <b>
              {a.kind} · {a.title}
            </b>
            <span>
              {a.ref ? `${a.ref} · ` : ""}
              {a.amount ? `${inr(a.amount)} · ` : ""}
              {ago(a.createdAt, now)}
            </span>
          </div>
          <div className="lv-side">
            <Badge s={a.status} />
            <span className="lv-chev">›</span>
          </div>
        </div>
      ))}
    </motion.div>
  );
}

/** Partner/staff side: incoming records to act on */
export function Incoming() {
  const live = useLive()!;
  useData(live.db);
  const now = useNow(20000);
  const role = live.app.roles?.find((r) => r.id === live.role);
  const open = (live.db.list("activity") as Activity[]).filter((a) => a.byRole !== live.role && ["new", "accepted", "in-progress"].includes(a.status)).sort((a, b) => b.createdAt - a.createdAt);
  const done = (live.db.list("activity") as Activity[]).filter((a) => a.status === "done").length;
  return (
    <motion.div className="lv-box lv-incoming" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="lv-head">
        <b>🔔 Incoming for {role?.name ?? "you"}</b>
        <span className="dv-sub">
          {open.length} open · {done} done
        </span>
      </div>
      {open.length === 0 && <div className="dv-sub lv-pad">Nothing waiting. Switch to the {live.app.roles?.[0]?.name ?? "customer"} side and place an order, booking or request — it lands here instantly.</div>}
      {open.slice(0, 5).map((a) => (
        <div key={a.id} className="lv-row lv-row-col">
          <div className="lv-line lv-tap" onClick={() => live.openFlow?.({ kind: "Record", label: a.kind, recordId: a.id })}>
            <span className="lv-emoji">{a.emoji}</span>
            <div className="lv-grow">
              <b>
                {a.kind} · {a.title}
              </b>
              <span>
                {a.byName} · {a.amount ? `${inr(a.amount)} · ` : ""}
                {ago(a.createdAt, now)}
              </span>
            </div>
            <Badge s={a.status} />
          </div>
          {a.lines && a.lines.length > 1 && <div className="lv-lines">{a.lines.map((l) => `${l.qty}× ${l.title}`).join(", ")}</div>}
          {a.note && <div className="lv-lines">📝 {a.note}</div>}
          <div className="lv-actions">
            {a.status === "new" && (
              <>
                <button className="lv-btn" onClick={() => move(live, a, "accepted")}>
                  Accept
                </button>
                <button className="lv-btn lv-ghost" onClick={() => move(live, a, "rejected")}>
                  Decline
                </button>
              </>
            )}
            {a.status === "accepted" && (
              <button className="lv-btn" onClick={() => move(live, a, "in-progress")}>
                Start
              </button>
            )}
            {a.status === "in-progress" && (
              <button className="lv-btn" onClick={() => move(live, a, "done")}>
                Mark completed
              </button>
            )}
          </div>
        </div>
      ))}
    </motion.div>
  );
}

/** Admin side: live numbers and every record */
export function Overview() {
  const live = useLive()!;
  useData(live.db);
  const now = useNow(20000);
  const all = (live.db.list("activity") as Activity[]).sort((a, b) => b.createdAt - a.createdAt);
  const valid = all.filter((a) => a.status !== "rejected" && a.status !== "cancelled");
  const value = valid.reduce((a, b) => a + b.amount, 0);
  return (
    <motion.div className="lv-box" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="lv-head">
        <b>📡 Live overview</b>
        <span className="dv-sub">updates instantly</span>
      </div>
      <div className="lv-stats">
        <div>
          <b>{all.length}</b>
          <span>Total</span>
        </div>
        <div>
          <b>{all.filter((a) => ["new", "accepted", "in-progress"].includes(a.status)).length}</b>
          <span>Open</span>
        </div>
        <div>
          <b>{all.filter((a) => a.status === "done").length}</b>
          <span>Completed</span>
        </div>
        <div>
          <b>{inr(value)}</b>
          <span>Value</span>
        </div>
      </div>
      {all.length === 0 ? (
        <div className="dv-sub lv-pad">No activity yet. Act as the {live.app.roles?.[0]?.name ?? "customer"} and it shows up here live.</div>
      ) : (
        <table className="dv-table lv-table">
          <thead>
            <tr>
              <th>What</th>
              <th>Who</th>
              <th>Value</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {all.slice(0, 8).map((a) => (
              <tr key={a.id} className="lv-tap" onClick={() => live.openFlow?.({ kind: "Record", label: a.kind, recordId: a.id })}>
                <td>
                  {a.emoji} {a.kind} · {a.title}
                  <div className="dv-sub">{ago(a.createdAt, now)}</div>
                </td>
                <td>{a.byName}</td>
                <td>{a.amount ? inr(a.amount) : "—"}</td>
                <td>
                  <Badge s={a.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </motion.div>
  );
}

/** Messages typed into a chat block, saved per screen */
export function chatKey(screenId: string, index: number) {
  return `${screenId}:${index}`;
}
export interface ChatMsg extends Row {
  key: string;
  from: "me" | "them";
  text: string;
  role: string;
}
