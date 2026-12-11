import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Item } from "../catalog/types";
import { useData } from "../engine/store";
import { PayCancelled, payNow } from "../lib/payments";
import { amountOf, cartLines, refundActivity, useLive, type Activity, type LiveState, type Status } from "./live";

/**
 * Complete in-app flows: every action button opens the real journey for it, with
 * validation, edge cases (full slots, bad coupons, failed payments) and a proper
 * confirmation that lands in the user's activity.
 */

export type FlowKind = "Order" | "Booking" | "Application" | "Registration" | "Subscription" | "Request" | "Submission" | "Upload" | "Share" | "Call" | "Download" | "Edit" | "Record" | "Inbox" | "Account";

export interface FlowReq {
  kind: FlowKind;
  label: string;
  item?: Item;
  note?: string;
  recordId?: string;
  fromCart?: boolean;
}

const RULES: [RegExp, FlowKind][] = [
  [/^(share|invite|refer|forward)\b/i, "Share"],
  [/^(call|dial|ring|voice call|video call)\b/i, "Call"],
  [/download|export|save pdf|invoice pdf/i, "Download"],
  [/upload|add photo|attach|scan|add document|add files?/i, "Upload"],
  [/^(edit|update|change|modify)\b/i, "Edit"],
  [/place order|checkout|pay\b|pay now|buy|order|add to cart|add to bag|reorder|purchase/i, "Order"],
  [/book|reserve|schedule|slot|appointment|rsvp seat/i, "Booking"],
  [/^(quick |easy |1-tap )?apply( now| for| to| here)?$|^apply (for|to|now)\b|\bhire\b|send proposal|place (a )?bid|submit (a )?bid/i, "Application"],
  [/join|register|enrol|enroll|sign up|rsvp|attend|get started|start free/i, "Registration"],
  [/subscribe|upgrade|unlock|go premium|get pro|membership/i, "Subscription"],
  [/request|quote|enquir|contact|call back|visit|raise|report|complain|ticket|help/i, "Request"],
  [/submit|post|publish|create|send|save|add new|new post|write/i, "Submission"],
];

/** Which flow a button label starts (navigation labels like "View cart" start none) */
export function flowKindFor(label: string): FlowKind | null {
  const l = label.trim();
  if (/^(view|see|go to|open|track|back|explore|browse|show|continue|next|done|close)\b/i.test(l)) return null;
  return RULES.find(([re]) => re.test(l))?.[1] ?? null;
}

/* ================================================================== */
/* shared pieces                                                       */
/* ================================================================== */

const inr = (n: number) => `₹${new Intl.NumberFormat("en-IN").format(Math.round(n))}`;
const refOf = (kind: FlowKind) => `${{ Order: "ORD", Booking: "BKG", Application: "APP", Registration: "MEM", Subscription: "SUB", Request: "REQ", Submission: "PST", Upload: "UPL" }[kind as string] ?? "REF"}-${Math.floor(1000 + Math.random() * 9000)}`;

type Field = { key: string; label: string; type?: "text" | "phone" | "email" | "textarea" | "number" | "select"; required?: boolean; placeholder?: string; options?: string[]; min?: number };

function validate(fields: Field[], v: Record<string, string>) {
  const e: Record<string, string> = {};
  for (const f of fields) {
    const x = (v[f.key] ?? "").trim();
    if (f.required && !x) e[f.key] = `${f.label} is required`;
    else if (x && f.type === "phone" && !/^[6-9]\d{9}$/.test(x)) e[f.key] = "Enter a valid 10-digit mobile number";
    else if (x && f.type === "email" && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(x)) e[f.key] = "Enter a valid email";
    else if (x && f.min && x.length < f.min) e[f.key] = `Please write at least ${f.min} characters`;
  }
  return e;
}

function Form({ fields, values, set, errors }: { fields: Field[]; values: Record<string, string>; set: (k: string, v: string) => void; errors: Record<string, string> }) {
  return (
    <div className="fl-form">
      {fields.map((f) => (
        <label key={f.key} className={errors[f.key] ? "has-error" : ""}>
          <span>
            {f.label}
            {f.required && <em>*</em>}
          </span>
          {f.type === "textarea" ? (
            <textarea rows={3} value={values[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />
          ) : f.type === "select" ? (
            <select value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)}>
              <option value="">Choose…</option>
              {f.options?.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          ) : (
            <div className={f.type === "phone" ? "fl-phone" : ""}>
              {f.type === "phone" && <b>+91</b>}
              <input
                value={values[f.key] ?? ""}
                inputMode={f.type === "phone" || f.type === "number" ? "numeric" : undefined}
                maxLength={f.type === "phone" ? 10 : undefined}
                placeholder={f.placeholder}
                onChange={(e) => set(f.key, f.type === "phone" ? e.target.value.replace(/\D/g, "") : e.target.value)}
              />
            </div>
          )}
          {errors[f.key] && <small className="fl-err">{errors[f.key]}</small>}
        </label>
      ))}
    </div>
  );
}

function useForm(fields: Field[], init: Record<string, string> = {}) {
  const [values, setValues] = useState<Record<string, string>>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => {
    setValues((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };
  const check = () => {
    const e = validate(fields, values);
    setErrors(e);
    return Object.values(e).every((x) => !x);
  };
  return { values, set, errors, check, node: <Form fields={fields} values={values} set={set} errors={errors} /> };
}

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <div className="fl-rows">
      {rows.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  );
}

/* ---------- date & slot ---------- */
const SLOTS = ["9:00 am", "10:00 am", "11:30 am", "1:00 pm", "3:00 pm", "4:30 pm", "6:00 pm", "7:30 pm"];
function days() {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return { key: d.toDateString(), label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-IN", { weekday: "short" }), num: d.getDate(), month: d.toLocaleDateString("en-IN", { month: "short" }) };
  });
}
function DateSlot({ value, onChange }: { value: { day?: string; slot?: string }; onChange: (v: { day?: string; slot?: string }) => void }) {
  const ds = useMemo(days, []);
  const day = value.day ?? ds[0].key;
  const di = ds.findIndex((d) => d.key === day);
  const now = new Date().getHours();
  const full = (i: number) => (i + di * 3) % 5 === 2 || (di === 0 && parseInt(SLOTS[i]) + (SLOTS[i].includes("pm") && !SLOTS[i].startsWith("12") ? 12 : 0) <= now);
  return (
    <div className="fl-dateslot">
      <div className="fl-days">
        {ds.map((d) => (
          <button key={d.key} className={d.key === day ? "is-on" : ""} onClick={() => onChange({ day: d.key, slot: undefined })}>
            <small>{d.label}</small>
            <b>{d.num}</b>
            <small>{d.month}</small>
          </button>
        ))}
      </div>
      <div className="fl-slots">
        {SLOTS.map((s, i) => (
          <button key={s} disabled={full(i)} className={value.slot === s ? "is-on" : ""} onClick={() => onChange({ day, slot: s })}>
            {s}
            {full(i) && <small>Full</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- address ---------- */
const SAVED = [
  { id: "home", tag: "🏠 Home", line: "Flat 302, Shanti Residency, Civil Lines", pin: "302006" },
  { id: "work", tag: "🏢 Work", line: "4th floor, Tower B, Cyber Park, Sector 62", pin: "201309" },
];
function Address({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [pinErr, setPinErr] = useState("");
  const f = useForm([
    { key: "house", label: "House / flat", required: true, placeholder: "e.g. B-204" },
    { key: "area", label: "Area / street", required: true, placeholder: "e.g. MG Road" },
    { key: "pin", label: "Pincode", required: true, type: "number", placeholder: "6 digits" },
    { key: "landmark", label: "Landmark", placeholder: "Optional" },
  ]);
  return (
    <div className="fl-stack">
      {SAVED.map((a) => (
        <button key={a.id} className={`fl-choice ${value === a.line ? "is-on" : ""}`} onClick={() => onChange(a.line)}>
          <b>{a.tag}</b>
          <small>
            {a.line} · {a.pin}
          </small>
        </button>
      ))}
      {!adding ? (
        <button className="fl-link" onClick={() => setAdding(true)}>
          + Add a new address
        </button>
      ) : (
        <div className="fl-card">
          {f.node}
          {pinErr && <div className="fl-err">{pinErr}</div>}
          <button
            className="fl-btn"
            onClick={() => {
              if (!f.check()) return;
              if (!/^\d{6}$/.test(f.values.pin)) return setPinErr("Pincode must be 6 digits");
              setPinErr("");
              onChange(`${f.values.house}, ${f.values.area} · ${f.values.pin}`);
              setAdding(false);
            }}
          >
            Save address
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- payment ---------- */
type PayState = "choose" | "processing" | "failed";
type PayProps = { amount: number; allowLater?: boolean; laterLabel?: string; label?: string; onPaid: (method: string) => void };

/** Real money through Razorpay: the app's owner connected their account in the Studio */
function RealPayment({ amount, allowLater, laterLabel, label, onPaid }: PayProps) {
  const live = useLive()!;
  const pay = live.pay!;
  const [method, setMethod] = useState<"online" | "later">("online");
  const [state, setState] = useState<PayState>("choose");
  const [why, setWhy] = useState("");
  const [note, setNote] = useState("");

  const go = async () => {
    setNote("");
    if (method === "later") return onPaid(laterLabel ?? "Pay later");
    setState("processing");
    try {
      const r = await payNow(pay, amount, label ?? "Payment", { prefill: { name: live.userName } });
      // the payment id rides along in the order's payment text, so a cancellation can refund it
      onPaid(`${r.method} · ${r.paymentId}`);
    } catch (e) {
      if (e instanceof PayCancelled) {
        setState("choose");
        setNote("Payment cancelled. No money was taken.");
      } else {
        setWhy((e as Error).message);
        setState("failed");
      }
    }
  };

  if (state === "processing")
    return (
      <div className="fl-center">
        <div className="fl-spinner" />
        <b>Waiting for payment…</b>
        <small>Finish paying in the Razorpay window</small>
        <b className="fl-amount">{inr(amount)}</b>
      </div>
    );
  if (state === "failed")
    return (
      <div className="fl-center">
        <span className="fl-big">⚠️</span>
        <b>Payment failed</b>
        <small>{why} No money was taken.</small>
        <button className="fl-btn" onClick={() => setState("choose")}>Try again</button>
      </div>
    );
  return (
    <div className="fl-stack">
      <div className="fl-total">
        <span>To pay</span>
        <b>{inr(amount)}</b>
      </div>
      {pay.mode === "test" && <small className="fl-hint">🧪 Test mode: no real money moves. Use Razorpay's test UPI success@razorpay or card 4111 1111 1111 1111.</small>}
      <button className={`fl-choice ${method === "online" ? "is-on" : ""}`} onClick={() => setMethod("online")}>
        <b>📲 Pay online</b>
        <small>UPI, cards, wallets, net banking</small>
      </button>
      {allowLater && (
        <button className={`fl-choice ${method === "later" ? "is-on" : ""}`} onClick={() => setMethod("later")}>
          <b>💵 {laterLabel ?? "Pay later"}</b>
          <small>No payment now</small>
        </button>
      )}
      {note && <div className="fl-err">{note}</div>}
      <button className="fl-btn" onClick={go}>{method === "later" ? "Confirm" : `Pay ${inr(amount)}`}</button>
      <small className="fl-secure">🔒 Secured by Razorpay</small>
    </div>
  );
}

function Payment(props: PayProps) {
  const live = useLive();
  return live?.pay ? <RealPayment {...props} /> : <DemoPayment {...props} />;
}

/** The demo payment screen, used until the app's owner connects Razorpay */
function DemoPayment({ amount, allowLater, laterLabel, onPaid }: PayProps) {
  const [method, setMethod] = useState<"upi" | "card" | "wallet" | "later">("upi");
  const [upi, setUpi] = useState("");
  const [card, setCard] = useState({ no: "", exp: "", cvv: "" });
  const [err, setErr] = useState("");
  const [state, setState] = useState<PayState>("choose");
  const [why, setWhy] = useState("");

  const pay = () => {
    setErr("");
    if (method === "upi" && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(upi)) return setErr("Enter a valid UPI ID, like name@okbank");
    if (method === "card") {
      const no = card.no.replace(/\s/g, "");
      if (!/^\d{16}$/.test(no)) return setErr("Card number must be 16 digits");
      const m = card.exp.match(/^(\d{2})\/(\d{2})$/);
      if (!m || +m[1] < 1 || +m[1] > 12) return setErr("Expiry must be MM/YY");
      const exp = new Date(2000 + +m[2], +m[1], 0);
      if (exp < new Date()) return setErr("This card has expired");
      if (!/^\d{3}$/.test(card.cvv)) return setErr("CVV must be 3 digits");
    }
    if (method === "later") return onPaid(laterLabel ?? "Pay later");
    setState("processing");
    setTimeout(() => {
      const fail = (method === "upi" && upi.toLowerCase().startsWith("fail")) || (method === "card" && card.no.replace(/\s/g, "").endsWith("0000"));
      if (fail) {
        setWhy(method === "upi" ? "Your bank declined the UPI request." : "Card declined by the issuing bank.");
        setState("failed");
      } else onPaid(method === "upi" ? `UPI · ${upi}` : method === "card" ? `Card ···· ${card.no.replace(/\s/g, "").slice(-4)}` : "Wallet");
    }, 1700);
  };

  if (state === "processing")
    return (
      <div className="fl-center">
        <div className="fl-spinner" />
        <b>Waiting for payment…</b>
        <small>{method === "upi" ? "Approve the request in your UPI app" : "Talking to your bank"}</small>
        <b className="fl-amount">{inr(amount)}</b>
      </div>
    );
  if (state === "failed")
    return (
      <div className="fl-center">
        <span className="fl-big">⚠️</span>
        <b>Payment failed</b>
        <small>{why} No money was taken.</small>
        <button className="fl-btn" onClick={() => setState("choose")}>
          Try again
        </button>
        <button className="fl-link" onClick={() => { setMethod(allowLater ? "later" : "card"); setState("choose"); }}>
          Use another method
        </button>
      </div>
    );

  return (
    <div className="fl-stack">
      <div className="fl-total">
        <span>To pay</span>
        <b>{inr(amount)}</b>
      </div>
      {([
        ["upi", "📲 UPI", "Any UPI app"],
        ["card", "💳 Debit / credit card", "Visa, Mastercard, RuPay"],
        ["wallet", "👛 Wallet", "Balance ₹1,240"],
        ...(allowLater ? [["later", `💵 ${laterLabel ?? "Pay later"}`, "No payment now"]] : []),
      ] as [typeof method, string, string][]).map(([id, t, s]) => (
        <button key={id} className={`fl-choice ${method === id ? "is-on" : ""}`} onClick={() => { setMethod(id); setErr(""); }}>
          <b>{t}</b>
          <small>{s}</small>
        </button>
      ))}
      {method === "upi" && (
        <div className="fl-form">
          <label>
            <span>UPI ID</span>
            <input value={upi} onChange={(e) => setUpi(e.target.value.trim())} placeholder="name@okbank" />
          </label>
          <small className="fl-hint">Demo tip: use fail@upi to see a failed payment</small>
        </div>
      )}
      {method === "card" && (
        <div className="fl-form">
          <label>
            <span>Card number</span>
            <input value={card.no} inputMode="numeric" maxLength={19} placeholder="4111 1111 1111 1111" onChange={(e) => setCard({ ...card, no: e.target.value.replace(/[^\d]/g, "").replace(/(\d{4})(?=\d)/g, "$1 ") })} />
          </label>
          <div className="fl-two">
            <label>
              <span>Expiry</span>
              <input value={card.exp} maxLength={5} placeholder="MM/YY" onChange={(e) => setCard({ ...card, exp: e.target.value.replace(/[^\d]/g, "").replace(/^(\d{2})(\d)/, "$1/$2") })} />
            </label>
            <label>
              <span>CVV</span>
              <input value={card.cvv} maxLength={3} inputMode="numeric" placeholder="•••" onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, "") })} />
            </label>
          </div>
          <small className="fl-hint">Demo tip: a card ending 0000 is declined</small>
        </div>
      )}
      {err && <div className="fl-err">{err}</div>}
      <button className="fl-btn" onClick={pay}>
        {method === "later" ? "Confirm" : `Pay ${inr(amount)}`}
      </button>
      <small className="fl-secure">🔒 100% secure payments</small>
    </div>
  );
}

/* ---------- confirmation ---------- */
function Done({ icon, title, sub, refNo, rows, onClose, onTrack, trackLabel }: { icon: string; title: string; sub?: string; refNo?: string; rows: [string, ReactNode][]; onClose: () => void; onTrack?: () => void; trackLabel?: string }) {
  return (
    <div className="fl-done">
      <motion.div className="fl-done-icon" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 12 }}>
        {icon}
      </motion.div>
      <b className="fl-done-title">{title}</b>
      {sub && <small>{sub}</small>}
      {refNo && <span className="fl-ref">{refNo}</span>}
      <Rows rows={rows} />
      {onTrack && (
        <button className="fl-btn" onClick={onTrack}>
          {trackLabel ?? "Track it"}
        </button>
      )}
      <button className={onTrack ? "fl-link" : "fl-btn"} onClick={onClose}>
        Done
      </button>
    </div>
  );
}

/* ---------- file picker ---------- */
const FILES = [
  { name: "IMG_2041.jpg", size: "2.4 MB", emoji: "🌄" },
  { name: "IMG_2042.jpg", size: "1.9 MB", emoji: "🏙️" },
  { name: "Selfie_0312.jpg", size: "1.1 MB", emoji: "🤳" },
  { name: "Receipt.pdf", size: "320 KB", emoji: "🧾" },
  { name: "Resume_2026.pdf", size: "182 KB", emoji: "📄" },
  { name: "Menu_card.png", size: "860 KB", emoji: "🍽️" },
];
function Picker({ picked, setPicked, max = 6 }: { picked: number[]; setPicked: (p: number[]) => void; max?: number }) {
  return (
    <div className="fl-picker">
      <div className="fl-src">
        <span>🖼️ Gallery</span>
        <span>📷 Camera</span>
        <span>📁 Files</span>
      </div>
      <div className="fl-files">
        {FILES.map((f, i) => {
          const on = picked.includes(i);
          return (
            <button key={f.name} className={on ? "is-on" : ""} onClick={() => setPicked(on ? picked.filter((x) => x !== i) : picked.length < max ? [...picked, i] : picked)}>
              <span>{f.emoji}</span>
              <small>{f.name}</small>
              {on && <i>{picked.indexOf(i) + 1}</i>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
function UploadProgress({ files, onDone, onCancel }: { files: number[]; onDone: () => void; onCancel: () => void }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setP((x) => (x >= 100 ? (clearInterval(t), 100) : x + 7)), 90);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (p >= 100) {
      const t = setTimeout(onDone, 300);
      return () => clearTimeout(t);
    }
  }, [p, onDone]);
  return (
    <div className="fl-stack">
      {files.map((i, k) => (
        <div key={i} className="fl-upl">
          <span>{FILES[i].emoji}</span>
          <div className="fl-grow">
            <b>{FILES[i].name}</b>
            <div className="fl-bar">
              <i style={{ width: `${Math.min(100, Math.max(0, p * 1.3 - k * 25))}%` }} />
            </div>
          </div>
          <small>{Math.min(100, Math.max(0, Math.round(p * 1.3 - k * 25)))}%</small>
        </div>
      ))}
      <button className="fl-link" onClick={onCancel}>
        Cancel upload
      </button>
    </div>
  );
}

/* ================================================================== */
/* flows                                                               */
/* ================================================================== */

interface FlowProps {
  req: FlowReq;
  live: LiveState | null;
  close: () => void;
  goActivity: () => void;
  activityName?: string;
  setTitle: (t: string, step?: string) => void;
  back: (fn: (() => void) | null) => void;
}

function save(live: LiveState | null, kind: string, title: string, emoji: string, amount: number, details: Record<string, string>, extra: Partial<Activity> = {}) {
  if (!live) return refOf(kind as FlowKind);
  const ref = refOf(kind as FlowKind);
  live.db.insert<Activity>("activity", {
    kind,
    title,
    emoji,
    amount,
    qty: 1,
    byRole: live.role,
    byName: live.userName,
    status: "new",
    history: [{ status: "new", at: Date.now(), by: live.userName }],
    ref,
    details,
    ...extra,
  });
  return ref;
}

/* ---------- order / checkout ---------- */
const COUPONS: Record<string, { label: string; apply: (s: number) => number; min?: number }> = {
  SAVE10: { label: "10% off, up to ₹100", apply: (s) => Math.min(100, Math.round(s * 0.1)) },
  FIRST50: { label: "₹50 off orders above ₹199", apply: () => 50, min: 199 },
};
function OrderFlow({ req, live, close, goActivity, activityName, setTitle, back }: FlowProps) {
  const initial = req.fromCart && live ? cartLines(live.db).map((l) => ({ title: l.title, emoji: l.emoji, amount: l.amount || 199, qty: l.qty })) : req.item ? [{ title: req.item.title, emoji: req.item.emoji ?? "🛍️", amount: amountOf(req.item.meta) || 249, qty: Number(req.note?.match(/^qty:(\d+)/)?.[1] ?? 1) }] : [];
  const [lines, setLines] = useState(initial);
  const [step, setStep] = useState(0);
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<string | null>(null);
  const [cErr, setCErr] = useState("");
  const [address, setAddress] = useState(SAVED[0].line);
  const [when, setWhen] = useState<"asap" | "later">("asap");
  const [slot, setSlot] = useState<{ day?: string; slot?: string }>({});
  const [slotErr, setSlotErr] = useState("");
  const [paid, setPaid] = useState("");
  const [ref, setRef] = useState("");

  const subtotal = lines.reduce((a, l) => a + l.amount * l.qty, 0);
  const fee = subtotal >= 499 ? 0 : 30;
  const tax = Math.round(subtotal * 0.05);
  const disc = coupon ? COUPONS[coupon].apply(subtotal) : 0;
  const total = Math.max(0, subtotal + fee + tax - disc);
  const steps = ["Review", "Address", "Delivery", "Payment"];
  useEffect(() => {
    setTitle(step < 4 ? "Checkout" : "Order placed", step < 4 ? `Step ${step + 1} of 4 · ${steps[step]}` : undefined);
    back(step > 0 && step < 4 ? () => setStep(step - 1) : null);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lines.length)
    return (
      <div className="fl-center">
        <span className="fl-big">🛒</span>
        <b>Your cart is empty</b>
        <small>Add something you like and come back here.</small>
        <button className="fl-btn" onClick={close}>Keep browsing</button>
      </div>
    );

  if (step === 0)
    return (
      <div className="fl-stack">
        {lines.map((l, i) => (
          <div key={l.title} className="fl-line">
            <span>{l.emoji}</span>
            <div className="fl-grow">
              <b>{l.title}</b>
              <small>{inr(l.amount)} each</small>
            </div>
            <div className="fl-qty">
              <button onClick={() => setLines(l.qty <= 1 ? lines.filter((_, j) => j !== i) : lines.map((x, j) => (j === i ? { ...x, qty: x.qty - 1 } : x)))}>{l.qty <= 1 ? "🗑" : "−"}</button>
              <b>{l.qty}</b>
              <button onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.min(10, x.qty + 1) } : x)))} disabled={l.qty >= 10}>+</button>
            </div>
          </div>
        ))}
        <div className="fl-coupon">
          <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCErr(""); }} placeholder="Coupon code (try SAVE10)" />
          {coupon ? (
            <button onClick={() => { setCoupon(null); setCode(""); }}>Remove</button>
          ) : (
            <button
              onClick={() => {
                const c = COUPONS[code];
                if (!code) return setCErr("Enter a code");
                if (!c) return setCErr("This coupon isn't valid");
                if (c.min && subtotal < c.min) return setCErr(`Add ${inr(c.min - subtotal)} more to use ${code}`);
                setCoupon(code);
              }}
            >
              Apply
            </button>
          )}
        </div>
        {cErr && <div className="fl-err">{cErr}</div>}
        {coupon && <div className="fl-ok">🎉 {coupon} applied · {COUPONS[coupon].label}</div>}
        <Rows rows={[["Item total", inr(subtotal)], ["Delivery", fee ? inr(fee) : "FREE"], ["Taxes", inr(tax)], ...(disc ? [["Discount", `−${inr(disc)}`] as [string, string]] : []), ["To pay", inr(total)]]} />
        {fee > 0 && <small className="fl-hint">Add {inr(499 - subtotal)} more for free delivery</small>}
        <button className="fl-btn" onClick={() => setStep(1)}>Continue · {inr(total)}</button>
      </div>
    );
  if (step === 1)
    return (
      <div className="fl-stack">
        <b className="fl-q">Where should we deliver?</b>
        <Address value={address} onChange={setAddress} />
        <button className="fl-btn" onClick={() => setStep(2)} disabled={!address}>Deliver here</button>
      </div>
    );
  if (step === 2)
    return (
      <div className="fl-stack">
        <b className="fl-q">When?</b>
        <button className={`fl-choice ${when === "asap" ? "is-on" : ""}`} onClick={() => setWhen("asap")}>
          <b>⚡ As soon as possible</b>
          <small>Arrives in 30–40 min</small>
        </button>
        <button className={`fl-choice ${when === "later" ? "is-on" : ""}`} onClick={() => setWhen("later")}>
          <b>🗓️ Schedule for later</b>
          <small>Pick a day and time</small>
        </button>
        {when === "later" && <DateSlot value={slot} onChange={(v) => { setSlot(v); setSlotErr(""); }} />}
        {slotErr && <div className="fl-err">{slotErr}</div>}
        <button className="fl-btn" onClick={() => (when === "later" && !slot.slot ? setSlotErr("Pick a time slot") : setStep(3))}>Continue to payment</button>
      </div>
    );
  if (step === 3)
    return (
      <Payment
        amount={total}
        label={lines.length === 1 ? lines[0].title : `${lines[0].title} + ${lines.length - 1} more`}
        allowLater
        laterLabel="Cash on delivery"
        onPaid={(m) => {
          setPaid(m);
          const r = save(live, "Order", lines.length === 1 ? lines[0].title : `${lines[0].title} + ${lines.length - 1} more`, lines[0].emoji, total, { Address: address, Delivery: when === "asap" ? "ASAP · 30–40 min" : `${slot.day} · ${slot.slot}`, Payment: m, Coupon: coupon ?? "—" }, { lines, qty: lines.reduce((a, l) => a + l.qty, 0) });
          if (req.fromCart && live) cartLines(live.db).forEach((l) => live.db.remove("cart", l.id));
          setRef(r);
          setStep(4);
        }}
      />
    );
  return (
    <Done
      icon="🎉"
      title="Order placed!"
      sub={when === "asap" ? "Arriving in 30–40 minutes" : `Scheduled for ${slot.day?.slice(0, 10)}, ${slot.slot}`}
      refNo={`Order ${ref}`}
      rows={[["Items", `${lines.reduce((a, l) => a + l.qty, 0)}`], ["Paid", paid], ["Total", inr(total)], ["Deliver to", address.slice(0, 34) + (address.length > 34 ? "…" : "")]]}
      onClose={close}
      onTrack={goActivity}
      trackLabel={`Track order${activityName ? ` in ${activityName}` : ""}`}
    />
  );
}

/* ---------- booking ---------- */
function BookingFlow({ req, live, close, goActivity, activityName, setTitle, back }: FlowProps) {
  const seats = req.note === "seats";
  const [step, setStep] = useState(seats ? 1 : 0);
  const [slot, setSlot] = useState<{ day?: string; slot?: string }>({});
  const [err, setErr] = useState("");
  const f = useForm(
    [
      { key: "name", label: "Full name", required: true },
      { key: "phone", label: "Mobile", type: "phone", required: true },
      { key: "email", label: "Email", type: "email", placeholder: "For the confirmation (optional)" },
      { key: "notes", label: "Anything we should know?", type: "textarea", placeholder: "Optional" },
    ],
    { name: live?.userName.replace(/ \w\.$/, "") ?? "" },
  );
  const [paid, setPaid] = useState("");
  const [ref, setRef] = useState("");
  const price = amountOf(req.item?.meta);
  const deposit = seats ? price : Math.round(price * 0.2);
  useEffect(() => {
    setTitle(step < 3 ? (seats ? "Confirm booking" : "Book") : "Booked", step < 3 ? `Step ${step + 1 - (seats ? 1 : 0)} of ${seats ? 2 : 3}` : undefined);
    back(step > (seats ? 1 : 0) && step < 3 ? () => setStep(step - 1) : null);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = (m: string) => {
    setPaid(m);
    setRef(save(live, "Booking", req.item?.title ?? req.label, req.item?.emoji ?? "📅", price, { When: seats ? "As selected" : `${slot.day?.slice(0, 10)} · ${slot.slot}`, Guest: `${f.values.name} · +91 ${f.values.phone}`, Payment: m, Notes: f.values.notes || "—" }));
    setStep(3);
  };
  if (step === 0)
    return (
      <div className="fl-stack">
        <div className="fl-item">
          <span>{req.item?.emoji ?? "📅"}</span>
          <div className="fl-grow">
            <b>{req.item?.title ?? req.label}</b>
            <small>{req.item?.subtitle}</small>
          </div>
          {req.item?.meta && <b>{req.item.meta}</b>}
        </div>
        <b className="fl-q">Pick a day and time</b>
        <DateSlot value={slot} onChange={(v) => { setSlot(v); setErr(""); }} />
        {err && <div className="fl-err">{err}</div>}
        <button className="fl-btn" onClick={() => (slot.slot ? setStep(1) : setErr("Pick an available time"))}>Continue</button>
      </div>
    );
  if (step === 1)
    return (
      <div className="fl-stack">
        {!seats && <div className="fl-ok">📅 {slot.day?.slice(0, 10)} · {slot.slot}</div>}
        {seats && <div className="fl-ok">💺 {req.item?.title}</div>}
        <b className="fl-q">Your details</b>
        {f.node}
        <button className="fl-btn" onClick={() => f.check() && (price ? setStep(2) : finish("Free"))}>{price ? "Continue to payment" : "Confirm booking"}</button>
      </div>
    );
  if (step === 2)
    return (
      <div className="fl-stack">
        {!seats && <small className="fl-hint">Pay a {inr(deposit)} deposit now ({inr(price - deposit)} at the venue), or pay everything later.</small>}
        <Payment amount={deposit} label={`Booking · ${req.item?.title ?? req.label}`} allowLater={!seats} laterLabel="Pay at venue" onPaid={finish} />
      </div>
    );
  return (
    <Done
      icon="📅"
      title="You're booked!"
      sub={seats ? "Your tickets are ready" : `${slot.day?.slice(0, 10)} at ${slot.slot}`}
      refNo={`Booking ${ref}`}
      rows={[["For", req.item?.title ?? req.label], ["Name", f.values.name], ["Payment", paid], ["Reminder", "We'll WhatsApp you a day before"]]}
      onClose={close}
      onTrack={goActivity}
      trackLabel={`See booking${activityName ? ` in ${activityName}` : ""}`}
    />
  );
}

/* ---------- application ---------- */
function ApplicationFlow({ req, live, close, goActivity, setTitle, back }: FlowProps) {
  const [step, setStep] = useState(0);
  const f = useForm(
    [
      { key: "name", label: "Full name", required: true },
      { key: "phone", label: "Mobile", type: "phone", required: true },
      { key: "email", label: "Email", type: "email", required: true },
      { key: "exp", label: "Experience", type: "select", required: true, options: ["Fresher", "1–3 years", "3–5 years", "5+ years"] },
      { key: "why", label: "Why are you a good fit?", type: "textarea", min: 20, required: true, placeholder: "2–3 lines" },
    ],
    { name: live?.userName.replace(/ \w\.$/, "") ?? "" },
  );
  const [picked, setPicked] = useState<number[]>([]);
  const [pErr, setPErr] = useState("");
  const [ref, setRef] = useState("");
  useEffect(() => {
    setTitle(step < 4 ? "Apply" : "Applied", step < 4 ? `Step ${Math.min(step, 2) + 1} of 3` : undefined);
    back(step > 0 && step < 3 ? () => setStep(step === 2 ? 1 : 0) : null);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  if (step === 0)
    return (
      <div className="fl-stack">
        <div className="fl-item">
          <span>{req.item?.emoji ?? "💼"}</span>
          <div className="fl-grow">
            <b>{req.item?.title ?? req.label}</b>
            <small>{req.item?.subtitle}</small>
          </div>
        </div>
        {f.node}
        <button className="fl-btn" onClick={() => f.check() && setStep(1)}>Next: resume</button>
      </div>
    );
  if (step === 1)
    return (
      <div className="fl-stack">
        <b className="fl-q">Attach your resume</b>
        <Picker picked={picked} setPicked={(p) => { setPicked(p.slice(-1)); setPErr(""); }} max={1} />
        {pErr && <div className="fl-err">{pErr}</div>}
        <button className="fl-btn" onClick={() => (picked.length ? setStep(15) : setPErr("Please attach a resume"))}>Upload</button>
      </div>
    );
  if (step === 15) return <UploadProgress files={picked} onDone={() => setStep(2)} onCancel={() => setStep(1)} />;
  if (step === 2)
    return (
      <div className="fl-stack">
        <b className="fl-q">Review your application</b>
        <Rows rows={[["Role", req.item?.title ?? req.label], ["Name", f.values.name], ["Mobile", `+91 ${f.values.phone}`], ["Email", f.values.email], ["Experience", f.values.exp], ["Resume", `📄 ${FILES[picked[0]].name}`]]} />
        <button className="fl-link" onClick={() => setStep(0)}>✏️ Edit details</button>
        <button
          className="fl-btn"
          onClick={() => {
            setRef(save(live, "Application", req.item?.title ?? req.label, req.item?.emoji ?? "💼", 0, { Name: f.values.name, Mobile: `+91 ${f.values.phone}`, Email: f.values.email, Experience: f.values.exp, Resume: FILES[picked[0]].name }, { note: f.values.why }));
            setStep(4);
          }}
        >
          Submit application
        </button>
      </div>
    );
  return <Done icon="📨" title="Application sent!" sub="Most employers reply within 2–3 days" refNo={ref} rows={[["Role", req.item?.title ?? req.label], ["Status", "Under review"]]} onClose={close} onTrack={goActivity} trackLabel="Track application" />;
}

/* ---------- registration / join ---------- */
function RegistrationFlow({ req, live, close, goActivity, setTitle, back }: FlowProps) {
  const paidPrice = amountOf(req.item?.meta) || 199;
  // "Sign up free", a free newsletter: nothing to choose, go straight to the details
  const freeOnly = /\bfree\b/i.test(`${req.label} ${req.item?.meta ?? ""} ${req.item?.subtitle ?? ""}`) && !amountOf(req.item?.meta);
  const [plan, setPlan] = useState<"free" | "paid">("free");
  const [step, setStep] = useState(freeOnly ? 1 : 0);
  const f = useForm([
    { key: "name", label: "Full name", required: true },
    { key: "phone", label: "Mobile", type: "phone", required: true },
    { key: "email", label: "Email", type: "email" },
  ], { name: live?.userName.replace(/ \w\.$/, "") ?? "" });
  const [paid, setPaid] = useState("Free");
  const [ref, setRef] = useState("");
  useEffect(() => {
    setTitle(step < 3 ? "Join" : "Welcome", step < 3 && !freeOnly ? `Step ${step + 1} of ${plan === "paid" ? 3 : 2}` : undefined);
    back(step > (freeOnly ? 1 : 0) && step < 3 ? () => setStep(step - 1) : null);
  }, [step, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = (m: string) => {
    setPaid(m);
    setRef(save(live, "Registration", req.item?.title ?? req.label, req.item?.emoji ?? "🎉", plan === "paid" ? paidPrice : 0, { Plan: plan === "paid" ? `Member · ${inr(paidPrice)}` : "Free", Name: f.values.name, Mobile: `+91 ${f.values.phone}`, Payment: m }));
    setStep(3);
  };
  if (step === 0)
    return (
      <div className="fl-stack">
        <b className="fl-q">Choose how you join</b>
        <button className={`fl-choice ${plan === "free" ? "is-on" : ""}`} onClick={() => setPlan("free")}>
          <b>🆓 Free</b>
          <small>Basic access · upgrade anytime</small>
        </button>
        <button className={`fl-choice ${plan === "paid" ? "is-on" : ""}`} onClick={() => setPlan("paid")}>
          <b>⭐ Member · {inr(paidPrice)}</b>
          <small>Full access, priority seats and member-only perks</small>
        </button>
        <button className="fl-btn" onClick={() => setStep(1)}>Continue</button>
      </div>
    );
  if (step === 1)
    return (
      <div className="fl-stack">
        {f.node}
        <label className="fl-check">
          <input type="checkbox" defaultChecked /> Send me updates on WhatsApp
        </label>
        <button className="fl-btn" onClick={() => f.check() && (plan === "paid" ? setStep(2) : finish("Free"))}>{plan === "paid" ? "Continue to payment" : "Join now"}</button>
      </div>
    );
  if (step === 2) return <Payment amount={paidPrice} label={`Membership · ${req.item?.title ?? req.label}`} onPaid={finish} />;
  return <Done icon="🎉" title={`Welcome, ${f.values.name.split(" ")[0]}!`} sub="You're in. Your member card is ready." refNo={ref} rows={[["Joined", req.item?.title ?? req.label], ["Plan", plan === "paid" ? "Member" : "Free"], ["Payment", paid]]} onClose={close} onTrack={goActivity} trackLabel="See my membership" />;
}

/* ---------- subscription ---------- */
function SubscriptionFlow({ req, live, close, goActivity, setTitle, back }: FlowProps) {
  // "₹499/mo · ₹4,999/yr" sets both prices; a single price is the monthly one
  const meta = (req.item?.meta ?? "").replace(/,/g, "");
  const perMonth = meta.match(/₹\s?(\d+)\s*\/\s*(mo|month)/i);
  const perYear = meta.match(/₹\s?(\d+)\s*\/\s*(yr|year)/i);
  const monthly = perMonth ? Number(perMonth[1]) : perYear ? Math.round(Number(perYear[1]) / 10) : amountOf(req.item?.meta) || 299;
  const yearly = perYear ? Number(perYear[1]) : monthly * 10;
  const [cycle, setCycle] = useState<"month" | "year">(req.note === "plan:month" || (perMonth && !perYear) ? "month" : "year");
  const [step, setStep] = useState(0);
  const [ref, setRef] = useState("");
  const [paid, setPaid] = useState("");
  const price = cycle === "year" ? yearly : monthly;
  // a membership's own services when the screen lists them (short lines), else the usual three
  const lines = (req.item?.body ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const perks = lines.length >= 2 && lines.every((l) => l.length <= 48) ? lines.slice(0, 6) : ["Everything unlocked", "No ads", "Download for offline"];
  useEffect(() => {
    setTitle(step < 2 ? "Subscribe" : "You're subscribed", step < 2 ? `Step ${step + 1} of 2` : undefined);
    back(step === 1 ? () => setStep(0) : null);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  if (step === 0)
    return (
      <div className="fl-stack">
        <b className="fl-q">Pick a plan</b>
        <button className={`fl-choice ${cycle === "month" ? "is-on" : ""}`} onClick={() => setCycle("month")}>
          <b>Monthly · {inr(monthly)}/mo</b>
          <small>Cancel anytime</small>
        </button>
        <button className={`fl-choice ${cycle === "year" ? "is-on" : ""}`} onClick={() => setCycle("year")}>
          <b>Yearly · {inr(yearly)}/yr {yearly < monthly * 12 && <em className="fl-save">{Math.round(12 - yearly / monthly)} months free</em>}</b>
          <small>Best value</small>
        </button>
        <ul className="fl-perks">
          {perks.map((p) => (
            <li key={p}>✓ {p}</li>
          ))}
        </ul>
        <button className="fl-btn" onClick={() => setStep(1)}>Continue · {inr(price)}</button>
      </div>
    );
  if (step === 1)
    return (
      <Payment
        amount={price}
        label={`Subscription · ${req.item?.title ?? req.label}`}
        onPaid={(m) => {
          setPaid(m);
          setRef(save(live, "Subscription", req.item?.title ?? req.label, "⭐", price, { Plan: cycle === "year" ? "Yearly" : "Monthly", Renews: new Date(Date.now() + (cycle === "year" ? 365 : 30) * 864e5).toDateString().slice(4), Payment: m }));
          setStep(2);
        }}
      />
    );
  return <Done icon="⭐" title="Subscription active" sub="Enjoy everything, starting now" refNo={ref} rows={[["Plan", cycle === "year" ? "Yearly" : "Monthly"], ["Paid", `${inr(price)} · ${paid}`]]} onClose={close} onTrack={goActivity} trackLabel="Manage subscription" />;
}

/* ---------- request / enquiry ---------- */
function RequestFlow({ req, live, close, goActivity, setTitle, back }: FlowProps) {
  const [step, setStep] = useState(0);
  const a = useForm([
    { key: "topic", label: "What do you need?", type: "select", required: true, options: [req.item?.title ?? req.label, "Price / quote", "Something else"].filter((x, i, arr) => arr.indexOf(x) === i) },
    { key: "desc", label: "Describe it", type: "textarea", required: true, min: 10, placeholder: "A few details help us respond faster" },
  ]);
  const b = useForm([
    { key: "name", label: "Your name", required: true },
    { key: "phone", label: "Mobile", type: "phone", required: true },
  ], { name: live?.userName.replace(/ \w\.$/, "") ?? "" });
  const [slot, setSlot] = useState<{ day?: string; slot?: string }>({});
  const [ref, setRef] = useState("");
  useEffect(() => {
    setTitle(step < 3 ? "Send a request" : "Request sent", step < 3 ? `Step ${step + 1} of 3` : undefined);
    back(step > 0 && step < 3 ? () => setStep(step - 1) : null);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  if (step === 0)
    return (
      <div className="fl-stack">
        {a.node}
        <button className="fl-btn" onClick={() => a.check() && setStep(1)}>Continue</button>
      </div>
    );
  if (step === 1)
    return (
      <div className="fl-stack">
        <b className="fl-q">When suits you? (optional)</b>
        <DateSlot value={slot} onChange={setSlot} />
        <button className="fl-btn" onClick={() => setStep(2)}>{slot.slot ? "Continue" : "Skip, any time is fine"}</button>
      </div>
    );
  if (step === 2)
    return (
      <div className="fl-stack">
        <b className="fl-q">How do we reach you?</b>
        {b.node}
        <button
          className="fl-btn"
          onClick={() => {
            if (!b.check()) return;
            setRef(save(live, "Request", a.values.topic, req.item?.emoji ?? "📩", amountOf(req.item?.meta), { Topic: a.values.topic, Preferred: slot.slot ? `${slot.day?.slice(0, 10)} · ${slot.slot}` : "Any time", Contact: `${b.values.name} · +91 ${b.values.phone}` }, { note: a.values.desc }));
            setStep(3);
          }}
        >
          Send request
        </button>
      </div>
    );
  return <Done icon="📩" title="Request received" sub="We usually reply within 2 hours" refNo={ref} rows={[["About", a.values.topic], ["We'll call", `+91 ${b.values.phone}`]]} onClose={close} onTrack={goActivity} trackLabel="Track request" />;
}

/* ---------- post / submission ---------- */
function SubmissionFlow({ req, live, close, goActivity, setTitle, back }: FlowProps) {
  const [step, setStep] = useState(0);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [aud, setAud] = useState("Everyone");
  const [err, setErr] = useState("");
  const [showPicker, setShowPicker] = useState(false);
  const [ref, setRef] = useState("");
  useEffect(() => {
    setTitle(step === 0 ? req.label : step === 1 ? "Posting…" : "Posted", undefined);
    back(null);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = () => {
    setRef(save(live, "Submission", text.slice(0, 40) || req.label, picked.length ? FILES[picked[0]].emoji : "📝", 0, { Visibility: aud, Attachments: picked.length ? picked.map((i) => FILES[i].name).join(", ") : "None" }, { note: text }));
    setStep(2);
  };
  if (step === 0)
    return (
      <div className="fl-stack">
        <textarea className="fl-compose" rows={5} value={text} onChange={(e) => { setText(e.target.value.slice(0, 500)); setErr(""); }} placeholder={`Write something${req.item ? ` about ${req.item.title}` : ""}…`} />
        <div className="fl-row-between">
          <small className="fl-hint">{text.length}/500</small>
          <button className="fl-link" onClick={() => setShowPicker(!showPicker)}>📎 {picked.length ? `${picked.length} attached` : "Attach"}</button>
        </div>
        {showPicker && <Picker picked={picked} setPicked={setPicked} max={4} />}
        <div className="fl-seg">
          {["Everyone", "Members", "Only me"].map((x) => (
            <button key={x} className={aud === x ? "is-on" : ""} onClick={() => setAud(x)}>{x}</button>
          ))}
        </div>
        {err && <div className="fl-err">{err}</div>}
        <button className="fl-btn" onClick={() => (text.trim().length < 3 && !picked.length ? setErr("Write something or attach a file") : picked.length ? setStep(1) : finish())}>Post</button>
      </div>
    );
  if (step === 1) return <UploadProgress files={picked} onDone={finish} onCancel={() => setStep(0)} />;
  return <Done icon="✅" title="Posted!" sub={`Visible to ${aud.toLowerCase()}`} refNo={ref} rows={[["Text", text ? `“${text.slice(0, 30)}${text.length > 30 ? "…" : ""}”` : "—"], ["Attachments", `${picked.length}`]]} onClose={close} onTrack={goActivity} trackLabel="See my posts" />;
}

/* ---------- upload ---------- */
function UploadFlow({ req, live, close, setTitle, back }: FlowProps) {
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    setTitle(step === 0 ? req.label : step === 1 ? "Uploading…" : "Uploaded", undefined);
    back(null);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  if (step === 0)
    return (
      <div className="fl-stack">
        <b className="fl-q">Choose files</b>
        <Picker picked={picked} setPicked={(p) => { setPicked(p); setErr(""); }} />
        <small className="fl-hint">Up to 6 files · JPG, PNG or PDF · max 10 MB each</small>
        {err && <div className="fl-err">{err}</div>}
        <button className="fl-btn" onClick={() => (picked.length ? setStep(1) : setErr("Select at least one file"))}>Upload {picked.length || ""}</button>
      </div>
    );
  if (step === 1)
    return (
      <UploadProgress
        files={picked}
        onDone={() => {
          save(live, "Submission", `Uploaded ${picked.length} file${picked.length > 1 ? "s" : ""}`, FILES[picked[0]].emoji, 0, { Files: picked.map((i) => FILES[i].name).join(", ") });
          setStep(2);
        }}
        onCancel={() => setStep(0)}
      />
    );
  return (
    <div className="fl-stack">
      <div className="fl-ok">✅ {picked.length} file{picked.length > 1 ? "s" : ""} uploaded</div>
      <div className="fl-files">
        {picked.map((i) => (
          <div key={i} className="fl-thumb">
            <span>{FILES[i].emoji}</span>
            <small>{FILES[i].name}</small>
            <small>{FILES[i].size}</small>
          </div>
        ))}
      </div>
      <button className="fl-btn" onClick={close}>Done</button>
      <button className="fl-link" onClick={() => { setPicked([]); setStep(0); }}>Upload more</button>
    </div>
  );
}

/* ---------- share ---------- */
function ShareFlow({ req, close, setTitle, back }: FlowProps) {
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => { setTitle("Share"); back(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (done) return <Done icon={done === "Copy link" ? "🔗" : "📤"} title={done === "Copy link" ? "Link copied" : `Shared to ${done}`} rows={[["Link", `karo.kits/s/${Math.random().toString(36).slice(2, 7)}`]]} onClose={close} />;
  return (
    <div className="fl-stack">
      <div className="fl-item">
        <span>{req.item?.emoji ?? "🔗"}</span>
        <div className="fl-grow">
          <b>{req.item?.title ?? req.label}</b>
          <small>{req.item?.subtitle ?? "Share with friends"}</small>
        </div>
      </div>
      <div className="fl-share">
        {[["💬", "WhatsApp"], ["📸", "Instagram"], ["✉️", "SMS"], ["📧", "Email"], ["🔗", "Copy link"], ["⋯", "More"]].map(([e, n]) => (
          <button key={n} onClick={() => setDone(n)}>
            <span>{e}</span>
            <small>{n}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- call ---------- */
function CallFlow({ req, close, setTitle, back }: FlowProps) {
  const [state, setState] = useState<"ringing" | "live" | "ended">("ringing");
  const [secs, setSecs] = useState(0);
  const [mute, setMute] = useState(false);
  const [spk, setSpk] = useState(false);
  const [rate, setRate] = useState(0);
  useEffect(() => { setTitle("Call"); back(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (state === "ringing") { const t = setTimeout(() => setState("live"), 2200); return () => clearTimeout(t); }
    if (state === "live") { const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }
  }, [state]);
  const who = req.item?.title ?? "Support";
  if (state === "ended")
    return (
      <div className="fl-center">
        <span className="fl-big">📞</span>
        <b>Call ended</b>
        <small>{who} · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</small>
        <small>How was the call?</small>
        <div className="fl-stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRate(n)}>{n <= rate ? "★" : "☆"}</button>)}</div>
        <button className="fl-btn" onClick={close}>{rate ? "Submit & close" : "Close"}</button>
      </div>
    );
  return (
    <div className="fl-call">
      <motion.div className="fl-call-av" animate={state === "ringing" ? { scale: [1, 1.08, 1] } : {}} transition={{ repeat: Infinity, duration: 1.2 }}>
        {req.item?.emoji ?? "🧑‍💼"}
      </motion.div>
      <b>{who}</b>
      <small>{state === "ringing" ? "Calling…" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`}</small>
      <div className="fl-call-btns">
        <button className={mute ? "is-on" : ""} onClick={() => setMute(!mute)}>{mute ? "🔇" : "🎙️"}<small>Mute</small></button>
        <button className={spk ? "is-on" : ""} onClick={() => setSpk(!spk)}>🔊<small>Speaker</small></button>
        <button className="fl-end" onClick={() => setState("ended")}>📵<small>End</small></button>
      </div>
    </div>
  );
}

/* ---------- download ---------- */
function DownloadFlow({ req, close, setTitle, back }: FlowProps) {
  const [p, setP] = useState(0);
  useEffect(() => { setTitle("Download"); back(null); const t = setInterval(() => setP((x) => (x >= 100 ? (clearInterval(t), 100) : x + 9)), 120); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const name = `${(req.item?.title ?? req.label).replace(/[^\w]+/g, "_").slice(0, 24)}.pdf`;
  if (p < 100)
    return (
      <div className="fl-center">
        <span className="fl-big">⬇️</span>
        <b>Downloading {name}</b>
        <div className="fl-bar fl-wide"><i style={{ width: `${p}%` }} /></div>
        <small>{p}% · {(p * 0.0124).toFixed(1)} of 1.2 MB</small>
        <button className="fl-link" onClick={close}>Cancel</button>
      </div>
    );
  return <Done icon="📄" title="Downloaded" sub="Saved to Downloads" rows={[["File", name], ["Size", "1.2 MB"]]} onClose={close} />;
}

/* ---------- edit ---------- */
function EditFlow({ req, close, setTitle, back }: FlowProps) {
  const f = useForm([
    { key: "title", label: "Title", required: true },
    { key: "subtitle", label: "Details" },
    { key: "meta", label: "Price / value" },
  ], { title: req.item?.title ?? "", subtitle: req.item?.subtitle ?? "", meta: req.item?.meta ?? "" });
  const [saved, setSaved] = useState(false);
  useEffect(() => { setTitle(saved ? "Saved" : "Edit"); back(null); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  if (saved) return <Done icon="💾" title="Changes saved" rows={[["Title", f.values.title], ["Details", f.values.subtitle || "—"], ["Value", f.values.meta || "—"]]} onClose={close} />;
  return (
    <div className="fl-stack">
      {f.node}
      <button className="fl-btn" onClick={() => f.check() && setSaved(true)}>Save changes</button>
      <button className="fl-link" onClick={close}>Discard</button>
    </div>
  );
}

/* ---------- record detail (my activity / incoming) ---------- */
const STATUS_LABEL: Record<Status, string> = { new: "Placed", accepted: "Accepted", "in-progress": "In progress", done: "Completed", rejected: "Declined", cancelled: "Cancelled" };
const PATH: Status[] = ["new", "accepted", "in-progress", "done"];
const REASONS_CUSTOMER = ["Changed my mind", "Booked by mistake", "Found a better option", "Taking too long", "Other"];
const REASONS_STAFF = ["Fully booked / out of stock", "Outside our area", "Closed at that time", "Details incomplete", "Other"];

function RecordFlow({ req, live, close, setTitle, back }: FlowProps) {
  useData(live!.db);
  const a = (live!.db.list("activity") as Activity[]).find((x) => x.id === req.recordId);
  const [mode, setMode] = useState<"view" | "cancel" | "reschedule" | "rate">("view");
  const [reason, setReason] = useState("");
  const [slot, setSlot] = useState<{ day?: string; slot?: string }>({});
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    setTitle(a ? `${a.kind} ${a.ref ?? ""}` : "Not found");
    back(mode !== "view" ? () => setMode("view") : null);
  }, [mode, a?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return <div className="fl-center"><span className="fl-big">🫥</span><b>This was removed</b><button className="fl-btn" onClick={close}>Close</button></div>;
  const mine = a.byRole === live!.role;
  const move = (status: Status, extra: Partial<Activity> = {}) => {
    live!.db.update("activity", a.id, { status, history: [...a.history, { status, at: Date.now(), by: live!.userName }], ...extra });
    if (status === "cancelled" || status === "rejected") void refundActivity(live!, a);
  };
  const open = ["new", "accepted", "in-progress"].includes(a.status);

  if (mode === "cancel")
    return (
      <div className="fl-stack">
        <b className="fl-q">{mine ? "Why are you cancelling?" : "Why are you declining?"}</b>
        {(mine ? REASONS_CUSTOMER : REASONS_STAFF).map((r) => (
          <button key={r} className={`fl-choice ${reason === r ? "is-on" : ""}`} onClick={() => { setReason(r); setErr(""); }}><b>{r}</b></button>
        ))}
        {a.amount > 0 && mine && <small className="fl-hint">{inr(a.amount)} will be refunded to your original payment method in 3–5 days.</small>}
        {err && <div className="fl-err">{err}</div>}
        <button className="fl-btn fl-danger" onClick={() => { if (!reason) return setErr("Pick a reason"); move(mine ? "cancelled" : "rejected", { reason }); setMode("view"); }}>
          {mine ? "Cancel it" : "Decline"}
        </button>
      </div>
    );
  if (mode === "reschedule")
    return (
      <div className="fl-stack">
        <b className="fl-q">Pick a new time</b>
        <DateSlot value={slot} onChange={(v) => { setSlot(v); setErr(""); }} />
        {err && <div className="fl-err">{err}</div>}
        <button className="fl-btn" onClick={() => { if (!slot.slot) return setErr("Pick a time"); live!.db.update("activity", a.id, { details: { ...a.details, When: `${slot.day?.slice(0, 10)} · ${slot.slot}` } }); setMode("view"); }}>Reschedule</button>
      </div>
    );
  if (mode === "rate")
    return (
      <div className="fl-stack">
        <b className="fl-q">How was it?</b>
        <div className="fl-stars big">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => { setStars(n); setErr(""); }}>{n <= stars ? "★" : "☆"}</button>)}</div>
        <textarea className="fl-compose" rows={3} value={review} onChange={(e) => setReview(e.target.value)} placeholder="Tell others what you liked (optional)" />
        {err && <div className="fl-err">{err}</div>}
        <button className="fl-btn" onClick={() => { if (!stars) return setErr("Tap a star rating"); live!.db.update("activity", a.id, { rating: stars, review }); setMode("view"); }}>Submit review</button>
      </div>
    );

  const idx = PATH.indexOf(a.status);
  return (
    <div className="fl-stack">
      <div className="fl-item">
        <span>{a.emoji}</span>
        <div className="fl-grow">
          <b>{a.title}</b>
          <small>{a.byName} · {new Date(a.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</small>
        </div>
        {a.amount > 0 && <b>{inr(a.amount)}</b>}
      </div>
      {a.status === "cancelled" || a.status === "rejected" ? (
        <div className="fl-err">{a.status === "cancelled" ? "Cancelled" : "Declined"}{a.reason ? ` · ${a.reason}` : ""}{a.amount > 0 ? " · refund started" : ""}</div>
      ) : (
        <div className="fl-timeline">
          {PATH.map((s, i) => (
            <div key={s} className={i < idx ? "is-done" : i === idx ? "is-now" : ""}>
              <i>{i < idx ? "✓" : i + 1}</i>
              <span>{STATUS_LABEL[s]}</span>
              <small>{a.history.find((h) => h.status === s) ? new Date(a.history.find((h) => h.status === s)!.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : ""}</small>
            </div>
          ))}
        </div>
      )}
      {a.lines && a.lines.length > 0 && <Rows rows={a.lines.map((l) => [`${l.qty}× ${l.title}`, inr(l.amount * l.qty)] as [string, string])} />}
      {a.details && <Rows rows={Object.entries(a.details)} />}
      {a.note && <div className="fl-note">📝 {a.note}</div>}
      {a.rating ? <div className="fl-ok">{"★".repeat(a.rating)} {a.review ? `“${a.review}”` : "Thanks for rating!"}</div> : null}

      <div className="fl-actions">
        {mine && open && a.status !== "in-progress" && <button className="fl-ghost fl-danger" onClick={() => setMode("cancel")}>Cancel</button>}
        {mine && open && a.kind === "Booking" && <button className="fl-ghost" onClick={() => setMode("reschedule")}>Reschedule</button>}
        {mine && a.status === "done" && !a.rating && <button className="fl-btn" onClick={() => setMode("rate")}>Rate & review</button>}
        {mine && a.kind === "Order" && (a.status === "done" || a.status === "cancelled") && (
          <button className="fl-ghost" onClick={() => { save(live, "Order", a.title, a.emoji, a.amount, { ...a.details, Reorder: `of ${a.ref}` }, { lines: a.lines, qty: a.qty }); close(); }}>Reorder</button>
        )}
        {!mine && a.status === "new" && (
          <>
            <button className="fl-btn" onClick={() => move("accepted")}>Accept</button>
            <button className="fl-ghost fl-danger" onClick={() => setMode("cancel")}>Decline</button>
          </>
        )}
        {!mine && a.status === "accepted" && <button className="fl-btn" onClick={() => move("in-progress")}>Start</button>}
        {!mine && a.status === "in-progress" && <button className="fl-btn" onClick={() => move("done")}>Mark completed</button>}
        <button className="fl-link" onClick={close}>{mine ? "Need help? Chat with us" : "Close"}</button>
      </div>
    </div>
  );
}

/* ---------- notifications inbox ---------- */
function InboxFlow({ live, close, goActivity, setTitle, back }: FlowProps) {
  useData(live!.db);
  const [read, setRead] = useState(false);
  useEffect(() => { setTitle("Notifications"); back(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = (live!.db.list("activity") as Activity[]).filter((a) => a.byRole === live!.role).sort((a, b) => b.createdAt - a.createdAt);
  const items = [
    ...mine.slice(0, 5).map((a) => ({ id: a.id, icon: a.emoji, title: `${a.kind} ${a.ref ?? ""} · ${STATUS_LABEL[a.status]}`, sub: a.title, rec: a.id })),
    { id: "o1", icon: "🎁", title: "Weekend offer: 20% off", sub: "Use code SAVE10 at checkout", rec: "" },
    { id: "o2", icon: "👋", title: `Welcome to ${live!.app.name}`, sub: "Complete your profile to get started", rec: "" },
  ];
  return (
    <div className="fl-stack">
      <div className="fl-row-between">
        <small className="fl-hint">{read ? "All caught up" : `${Math.min(3, items.length)} unread`}</small>
        <button className="fl-link" onClick={() => setRead(true)}>Mark all read</button>
      </div>
      {items.map((n, i) => (
        <button key={n.id} className={`fl-notif ${!read && i < 3 ? "is-new" : ""}`} onClick={() => (n.rec ? live!.openFlow?.({ kind: "Record", label: "", recordId: n.rec }) : goActivity())}>
          <span>{n.icon}</span>
          <div className="fl-grow">
            <b>{n.title}</b>
            <small>{n.sub}</small>
          </div>
        </button>
      ))}
      <button className="fl-link" onClick={close}>Close</button>
    </div>
  );
}

/* ---------- account menu ---------- */
function AccountFlow({ live, close, goActivity, setTitle, back }: FlowProps) {
  useEffect(() => { setTitle("Account"); back(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const count = live ? (live.db.list("activity") as Activity[]).filter((a) => a.byRole === live.role).length : 0;
  const [msg, setMsg] = useState("");
  return (
    <div className="fl-stack">
      <div className="fl-profile">
        <span>🙂</span>
        <b>{live?.userName ?? "You"}</b>
        <small>+91 98765 43210 · Member since 2025</small>
      </div>
      {[
        ["📋", "My activity", `${count} records`, goActivity],
        ["❤️", "Favourites", `${live ? live.db.list("favs").length : 0} saved`, () => setMsg(live && live.db.list("favs").length ? `Saved: ${(live.db.list("favs") as unknown as { title: string }[]).map((f) => f.title).join(", ")}` : "Tap ♡ on anything to save it here")],
        ["📍", "Saved addresses", "2 saved", () => setMsg("2 addresses saved: Home, Work")],
        ["💳", "Payment methods", "UPI · Card", () => setMsg("UPI and 1 card saved")],
        ["🔔", "Notifications", "On", () => setMsg("Notifications are on")],
        ["🌐", "Language", "English", () => setMsg("Hindi, Tamil, Marathi and more available")],
        ["💬", "Help & support", "24×7", () => setMsg("Our team replies in under 5 minutes")],
      ].map(([i, t, s, fn]) => (
        <button key={t as string} className="fl-menu" onClick={fn as () => void}>
          <span>{i as string}</span>
          <b>{t as string}</b>
          <small>{s as string}</small>
          <em>›</em>
        </button>
      ))}
      {msg && <div className="fl-ok">{msg}</div>}
      <button className="fl-link fl-danger" onClick={close}>Log out</button>
    </div>
  );
}

/* ================================================================== */
/* host                                                                */
/* ================================================================== */

const FLOWS: Record<FlowKind, (p: FlowProps) => ReactNode> = {
  Order: (p) => <OrderFlow {...p} />,
  Booking: (p) => <BookingFlow {...p} />,
  Application: (p) => <ApplicationFlow {...p} />,
  Registration: (p) => <RegistrationFlow {...p} />,
  Subscription: (p) => <SubscriptionFlow {...p} />,
  Request: (p) => <RequestFlow {...p} />,
  Submission: (p) => <SubmissionFlow {...p} />,
  Upload: (p) => <UploadFlow {...p} />,
  Share: (p) => <ShareFlow {...p} />,
  Call: (p) => <CallFlow {...p} />,
  Download: (p) => <DownloadFlow {...p} />,
  Edit: (p) => <EditFlow {...p} />,
  Record: (p) => <RecordFlow {...p} />,
  Inbox: (p) => <InboxFlow {...p} />,
  Account: (p) => <AccountFlow {...p} />,
};

/** Full-screen flow inside the phone/browser frame */
export function FlowHost({ req, onClose, onGoActivity, activityName }: { req: FlowReq | null; onClose: () => void; onGoActivity: () => void; activityName?: string }) {
  const live = useLive();
  const [title, setT] = useState("");
  const [step, setStep] = useState<string | undefined>();
  const [backFn, setBackFn] = useState<(() => void) | null>(null);
  return (
    <AnimatePresence>
      {req && (
        <motion.div className="fl-wrap" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 36 }}>
          <div className="fl-head">
            <button onClick={() => (backFn ? backFn() : onClose())} aria-label="Back">
              {backFn ? "‹" : "✕"}
            </button>
            <div className="fl-head-t">
              <b>{title}</b>
              {step && <small>{step}</small>}
            </div>
            {backFn && (
              <button onClick={onClose} aria-label="Close">
                ✕
              </button>
            )}
          </div>
          <div className="fl-body">
            {FLOWS[req.kind]({
              req,
              live,
              close: onClose,
              goActivity: () => {
                onClose();
                onGoActivity();
              },
              activityName,
              setTitle: (t, s) => {
                setT(t);
                setStep(s);
              },
              back: (fn) => setBackFn(() => fn),
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
