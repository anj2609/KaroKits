import { useEffect, useState } from "react";
import { KeysForm } from "../components/PaymentsSetup";
import { payApi, type PayAccount } from "../lib/payments";
import type { ApiError } from "../lib/publishApi";

/**
 * #/team/payments — for the Karo Kits team: every client who chose "Set it up for me".
 * The team creates the Razorpay account in the client's name (ideally through the Razorpay
 * Partner dashboard), then pastes its keys here. The client's app switches to real payments
 * the next time they open the Studio.
 */
export function TeamPayments() {
  const [list, setList] = useState<PayAccount[] | "offline" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = () => payApi.requests().then(setList, (e: ApiError) => setList(e.offline ? "offline" : []));
  useEffect(() => {
    void load();
  }, []);

  if (list === null) return <div className="page-loading"><span /></div>;
  return (
    <div className="team-pay">
      <h1>💳 Payment setup requests</h1>
      <p className="muted">
        Clients who asked us to set up payments. For each one: create the Razorpay account <b>in the client's business name, with their bank and KYC</b> (Razorpay Partner dashboard → Add client), then paste
        its API keys below. Never take clients' money into the Karo Kits account.
      </p>
      {list === "offline" && <div className="card-soft">The local server isn't running. Start it with <code>npm run server</code>.</div>}
      {list !== "offline" && list.length === 0 && <div className="card-soft muted">No requests yet.</div>}
      {list !== "offline" &&
        list.map((a) => (
          <div key={a.projectId} className="store-account">
            <div className="store-account-head">
              <span className="store-icon">{a.status === "connected" ? "✅" : "⏳"}</span>
              <b>{a.request?.businessName ?? a.appName}</b>
              <span className="muted small">app: {a.appName}</span>
              <span className={`ok-pill ${a.status === "requested" ? "warn" : ""}`}>{a.status === "connected" ? `Connected · ${a.mode}` : "Waiting for us"}</span>
            </div>
            {a.request && (
              <dl>
                <dt>Owner</dt>
                <dd>{a.request.ownerName}</dd>
                <dt>Mobile</dt>
                <dd>{a.request.phone}</dd>
                <dt>Email</dt>
                <dd>{a.request.email}</dd>
                {a.request.gst && (<><dt>GST</dt><dd>{a.request.gst}</dd></>)}
                {a.request.note && (<><dt>Note</dt><dd>{a.request.note}</dd></>)}
                <dt>Asked</dt>
                <dd>{new Date(a.request.requestedAt).toLocaleString()}</dd>
              </dl>
            )}
            {open === a.projectId ? (
              <KeysForm project={{ id: a.projectId, name: a.appName }} setup="managed" onDone={() => (setOpen(null), void load())} onCancel={() => setOpen(null)} />
            ) : (
              <div className="row-gap">
                <button className="btn btn-dark btn-sm" onClick={() => setOpen(a.projectId)}>{a.status === "connected" ? "Change keys" : "Add their Razorpay keys"}</button>
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
