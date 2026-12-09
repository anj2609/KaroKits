import { useEffect, useState } from "react";
import type { CatalogApp } from "../catalog/types";
import { getEngine } from "../catalog";
import type { Project } from "../lib/project";
import { payApi, type PayAccount, type PayRecord } from "../lib/payments";
import { ApiError } from "../lib/publishApi";
import { toast } from "./ui";

/**
 * Studio → Features → Payments power-up: connect real payments.
 * Two ways, same result (the account is always in the client's name, money goes to their bank):
 *  - "I'll add my own keys": the client pastes their Razorpay keys
 *  - "Set it up for me": the client sends their details; the Karo Kits team creates the
 *    account and connects it from #/team/payments
 */

type Update = (fn: (p: Project) => Project) => void;

const STATUS_TEXT: Record<PayRecord["status"], string> = { created: "Started", paid: "Paid", failed: "Failed", refunded: "Refunded", "partly-refunded": "Part refunded" };

export function PaymentsSetup({ app, project, update }: { app: CatalogApp; project: Project; update: Update }) {
  const [acct, setAcct] = useState<PayAccount | null | "offline" | undefined>(undefined);
  const [payments, setPayments] = useState<PayRecord[]>([]);
  const [way, setWay] = useState<"own" | "managed">(project.payments?.setup ?? "own");
  const [editing, setEditing] = useState(false);

  const sync = (a: PayAccount | null) => {
    setAcct(a);
    // the app only needs the public part, to know to open the real checkout
    update((p) => ({ ...p, payments: a ? { setup: a.setup, status: a.status, keyId: a.keyId, mode: a.mode } : undefined }));
  };
  const load = () =>
    payApi.get(project.id).then(
      (r) => {
        setPayments(r.payments);
        const a = r.account;
        const same = JSON.stringify(a ? { setup: a.setup, status: a.status, keyId: a.keyId, mode: a.mode } : undefined) === JSON.stringify(project.payments);
        if (same) setAcct(a);
        else sync(a);
      },
      (e: ApiError) => setAcct(e.offline ? "offline" : null),
    );
  useEffect(() => {
    void load();
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (acct === undefined) return <div className="card-soft muted small">Checking payments…</div>;
  if (acct === "offline")
    return (
      <div className="card-soft small">
        <b>💳 Real payments</b>
        <p className="muted">Payments connect through the local server, which isn't running. Start it with <code>npm run server</code>. Until then the app shows a demo payment screen.</p>
      </div>
    );

  return (
    <div className="store-account pay-setup">
      <div className="store-account-head">
        <span className="store-icon">💳</span>
        <b>Real payments · Razorpay</b>
        {acct?.status === "connected" && <span className="ok-pill">✓ {acct.mode === "live" ? "Live" : "Test mode"}</span>}
        {acct?.status === "requested" && <span className="ok-pill warn">⏳ Requested</span>}
      </div>

      {acct?.status === "connected" && !editing ? (
        <Connected app={app} project={project} acct={acct} payments={payments} onChange={sync} onEdit={() => setEditing(true)} reload={load} />
      ) : acct?.status === "requested" && !editing ? (
        <>
          <p className="small">
            Our team will set up Razorpay for <b>{acct.request?.businessName}</b> and call {acct.request?.ownerName} on {acct.request?.phone}. The account is made in your business's name and the money goes
            straight to your bank. Until it's ready, the app shows a demo payment screen.
          </p>
          <div className="row-gap">
            <button className="btn btn-ghost btn-sm" onClick={() => (setWay("own"), setEditing(true))}>I'll add my own keys instead</button>
            <button className="btn btn-ghost btn-sm" onClick={() => payApi.disconnect(project.id).then(() => sync(null))}>Cancel request</button>
          </div>
        </>
      ) : (
        <>
          <p className="small muted">Customers pay with UPI, cards, wallets or net banking, and the money goes straight to the business's bank account. Without this, the app shows a demo payment screen.</p>
          <div className="segmented wide">
            <button className={way === "own" ? "is-on" : ""} onClick={() => setWay("own")}>I'll add my own keys</button>
            <button className={way === "managed" ? "is-on" : ""} onClick={() => setWay("managed")}>Set it up for me</button>
          </div>
          {way === "own" ? (
            <KeysForm project={project} setup="own" onDone={(a) => (sync(a), setEditing(false))} onCancel={editing ? () => setEditing(false) : undefined} />
          ) : (
            <RequestForm project={project} onDone={(a) => (sync(a), setEditing(false))} />
          )}
        </>
      )}
    </div>
  );
}

/** Paste Razorpay keys (used by the client, and by the team for "set it up for me") */
export function KeysForm({ project, setup, onDone, onCancel }: { project: Pick<Project, "id" | "name">; setup: "own" | "managed"; onDone: (a: PayAccount) => void; onCancel?: () => void }) {
  const [k, setK] = useState({ keyId: "", keySecret: "", webhookSecret: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await payApi.connect(project.id, { ...k, appName: project.name, setup });
      toast("✅", "Razorpay connected", r.account.mode === "live" ? "Live payments are on" : "Test mode: no real money moves yet");
      onDone(r.account);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="conn-form">
      <p className="small muted">
        Razorpay Dashboard → Account &amp; Settings → API Keys → Generate key. Start with <b>Test mode</b> keys (rzp_test_…) to try it safely; switch to Live keys once Razorpay has approved the business.
      </p>
      <div className="two-col">
        <label>
          <span>Key ID</span>
          <input className="input mono" value={k.keyId} placeholder="rzp_test_…" onChange={(e) => setK({ ...k, keyId: e.target.value.trim() })} />
        </label>
        <label>
          <span>Key Secret</span>
          <input className="input mono" type="password" autoComplete="off" value={k.keySecret} onChange={(e) => setK({ ...k, keySecret: e.target.value.trim() })} />
        </label>
      </div>
      <label>
        <span>Webhook secret (optional)</span>
        <input className="input mono" type="password" autoComplete="off" value={k.webhookSecret} onChange={(e) => setK({ ...k, webhookSecret: e.target.value.trim() })} />
      </label>
      <p className="small muted">The secret is kept encrypted on the server and never shown again or put in the app.</p>
      {err && <p className="small warn">{err}</p>}
      <div className="row-gap">
        <button className="btn btn-dark btn-sm" disabled={busy || !k.keyId || !k.keySecret} onClick={save}>{busy ? "Checking with Razorpay…" : "Connect Razorpay"}</button>
        {onCancel && <button className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}

function RequestForm({ project, onDone }: { project: Project; onDone: (a: PayAccount) => void }) {
  const [f, setF] = useState({ businessName: project.name, ownerName: "", phone: "", email: "", gst: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await payApi.requestSetup(project.id, { ...f, appName: project.name });
      toast("📨", "Request sent", "Our team will set up payments and call you");
      onDone(r.account);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof typeof f, label: string, extra: Record<string, string> = {}) => (
    <label>
      <span>{label}</span>
      <input className="input" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} {...extra} />
    </label>
  );
  return (
    <div className="conn-form">
      <p className="small muted">
        Our team creates the Razorpay account and connects it for you. It's made in <b>your business's name</b>, so the money goes straight to your bank. We'll call to collect your KYC documents (PAN, bank
        details, business proof).
      </p>
      <div className="two-col">
        {field("businessName", "Business name")}
        {field("ownerName", "Owner's name")}
        {field("phone", "Mobile", { inputMode: "tel", placeholder: "98XXXXXXXX" })}
        {field("email", "Email", { type: "email" })}
      </div>
      {field("gst", "GST number (if you have one)")}
      {field("note", "Anything we should know (optional)")}
      {err && <p className="small warn">{err}</p>}
      <button className="btn btn-dark btn-sm" disabled={busy} onClick={send}>{busy ? "Sending…" : "Ask the team to set it up"}</button>
    </div>
  );
}

function Connected({ app, project, acct, payments, onChange, onEdit, reload }: { app: CatalogApp; project: Project; acct: PayAccount; payments: PayRecord[]; onChange: (a: PayAccount | null) => void; onEdit: () => void; reload: () => void }) {
  const on = project.addons.includes("addon-payments");
  return (
    <>
      <div className="conn-row">
        <span className="mono small">{acct.keyId}</span>
        <span className="small muted">{acct.setup === "managed" ? "set up by the Karo Kits team" : "your own keys"}</span>
        <button className="btn btn-ghost btn-sm" onClick={onEdit}>Change keys</button>
        <button className="btn btn-ghost btn-sm" onClick={() => confirm("Disconnect Razorpay? The app goes back to the demo payment screen.") && payApi.disconnect(project.id).then(() => onChange(null))}>Disconnect</button>
      </div>
      {!on && <p className="small warn">Switch the Payments power-up on to use it in the app.</p>}
      {acct.mode === "test" ? (
        <p className="small muted">🧪 Test mode: try it in the preview with UPI <code>success@razorpay</code> or card <code>4111 1111 1111 1111</code> (any future expiry, any CVV). No real money moves.</p>
      ) : (
        <p className="small">💰 Live: customers pay real money into the business's Razorpay account.</p>
      )}
      <p className="small muted">
        Webhook {acct.hasWebhook ? "secret saved" : "not set"}: in Razorpay → Webhooks, point <code>https://&lt;your server&gt;/api/pay-webhook/{project.id}</code> at <i>payment.captured, payment.failed, refund.processed</i>. It needs
        the server online on the internet; the app works without it.
      </p>
      <RouteSetup app={app} project={project} acct={acct} onChange={onChange} />
      {payments.length > 0 && (
        <div className="pay-list">
          <div className="row-between">
            <b className="small">Recent payments</b>
            <button className="btn btn-ghost btn-sm" onClick={reload}>Refresh</button>
          </div>
          {payments.slice(0, 8).map((p) => (
            <div key={p.id} className="pay-row small">
              <span>{p.label}</span>
              <span className="muted">{p.method ?? "—"}</span>
              <b>₹{p.amount}</b>
              <span className={`pill ${p.status === "paid" ? "pill-ok" : ""}`}>{STATUS_TEXT[p.status]}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Marketplace kits (food delivery and the like): split each payment between the shop and the platform */
function RouteSetup({ app, project, acct, onChange }: { app: CatalogApp; project: Project; acct: PayAccount; onChange: (a: PayAccount) => void }) {
  const engine = getEngine(app.id);
  const vendors = engine?.module === "orders" ? engine.vendors : [];
  const [open, setOpen] = useState(!!acct.route);
  const [pct, setPct] = useState(String(acct.route?.commissionPct ?? (engine?.module === "orders" ? engine.commissionPct : 15)));
  const [accs, setAccs] = useState<Record<string, string>>(acct.route?.accounts ?? {});
  const [err, setErr] = useState<string | null>(null);
  if (!vendors.length) return null;
  const save = () =>
    payApi.route(project.id, { commissionPct: Number(pct), accounts: accs }).then(
      (r) => (setErr(null), onChange(r.account), toast("✅", "Payment split saved")),
      (e: Error) => setErr(e.message),
    );
  return (
    <div className="conn-form">
      <label className="pay-check">
        <input type="checkbox" checked={open} onChange={(e) => { setOpen(e.target.checked); if (!e.target.checked && acct.route) void payApi.route(project.id, { off: true }).then((r) => onChange(r.account)); }} />
        <span>Split each payment with the restaurant (Razorpay Route)</span>
      </label>
      {open && (
        <>
          <p className="small muted">
            Each restaurant gets its share straight to its own bank; your commission stays in this account. Add each restaurant in Razorpay → Route → Linked accounts and paste its id (acc_…). Restaurants
            without one are paid out by you.
          </p>
          <label>
            <span>Your commission %</span>
            <input className="input" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} />
          </label>
          {vendors.map((v) => (
            <label key={v.id}>
              <span>{v.emoji} {v.name}</span>
              <input className="input mono" placeholder="acc_…" value={accs[v.id] ?? ""} onChange={(e) => setAccs({ ...accs, [v.id]: e.target.value.trim() })} />
            </label>
          ))}
          {err && <p className="small warn">{err}</p>}
          <button className="btn btn-dark btn-sm" onClick={save}>Save split</button>
        </>
      )}
    </div>
  );
}
