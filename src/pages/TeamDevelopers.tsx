import { useEffect, useState } from "react";
import { SERVICES, rupees } from "../lib/devPlans";
import { ApiError, call } from "../lib/publishApi";

interface DevRequest {
  id: string;
  plan: string;
  name: string;
  phone: string;
  email: string;
  need: string;
  prefer: string;
  appName?: string;
  services?: string[];
  once?: number;
  monthly?: number;
  saving?: number;
  answers?: string[];
  at: number;
  status: "new" | "contacted" | "done";
}

const PLAN_LABEL: Record<string, string> = { package: "🧩 Package", chat: "💬 Free quick chat", call: "🎥 Video call", build: "🛠️ Custom build", dedicated: "🧑‍💻 Dedicated developer" };

/** #/team/developers: clients who asked for a developer, with the package they put together */
export function TeamDevelopers() {
  const [list, setList] = useState<DevRequest[] | "offline" | null>(null);
  const load = () => call<DevRequest[]>("GET", "/dev-requests").then(setList, (e: ApiError) => setList(e.offline ? "offline" : []));
  useEffect(() => {
    void load();
  }, []);
  const mark = (id: string, status: DevRequest["status"]) => call("POST", `/dev-requests/${id}`, { status }).then(load);

  if (list === null) return <div className="page-loading"><span /></div>;
  return (
    <div className="team-pay">
      <h1>🧑‍💻 Developer requests</h1>
      <p className="muted">Clients who asked for more customisation. Reach them the way they chose, confirm the scope on the free kick-off call, then mark the request.</p>
      {list === "offline" && <div className="card-soft">The local server isn't running. Start it with <code>npm run server</code>.</div>}
      {list !== "offline" && list.length === 0 && <div className="card-soft muted">No requests yet.</div>}
      {list !== "offline" &&
        list.map((r) => {
          const services = (r.services ?? []).map((id) => SERVICES.find((s) => s.id === id)).filter((s) => !!s);
          return (
            <div key={r.id} className="store-account">
              <div className="store-account-head">
                <b>{r.name}</b>
                <span className="muted small">{PLAN_LABEL[r.plan] ?? r.plan}</span>
                {r.plan === "package" && (
                  <span className="muted small">
                    {rupees(r.once ?? 0)} one-time{r.monthly ? ` + ${rupees(r.monthly)}/mo` : ""}
                    {r.saving ? ` (saved ${rupees(r.saving)})` : ""}
                  </span>
                )}
                <span className={`ok-pill ${r.status === "new" ? "warn" : ""}`}>{r.status === "new" ? "New" : r.status === "contacted" ? "Contacted" : "Done"}</span>
              </div>
              <dl>
                {r.appName && (<><dt>App</dt><dd>{r.appName}</dd></>)}
                <dt>Mobile</dt>
                <dd>{r.phone}</dd>
                {r.email && (<><dt>Email</dt><dd>{r.email}</dd></>)}
                <dt>Reach by</dt>
                <dd>{r.prefer}</dd>
                {services.length > 0 && (
                  <>
                    <dt>Package</dt>
                    <dd>
                      {services.map((s) => (
                        <div key={s.id}>
                          {s.icon} {s.name} · {s.included ? "included" : `${rupees(s.price)}${s.billing === "monthly" ? "/mo" : ""}`}
                        </div>
                      ))}
                    </dd>
                  </>
                )}
                {r.answers && r.answers.length > 0 && (
                  <>
                    <dt>Answers</dt>
                    <dd>{r.answers.map((a) => <div key={a}>{a}</div>)}</dd>
                  </>
                )}
                {r.need && (<><dt>Note</dt><dd style={{ whiteSpace: "pre-wrap" }}>{r.need}</dd></>)}
                <dt>Asked</dt>
                <dd>{new Date(r.at).toLocaleString()}</dd>
              </dl>
              <div className="row-gap">
                {r.status !== "contacted" && <button className="btn btn-ghost btn-sm" onClick={() => mark(r.id, "contacted")}>Mark contacted</button>}
                {r.status !== "done" && <button className="btn btn-dark btn-sm" onClick={() => mark(r.id, "done")}>Mark done</button>}
              </div>
            </div>
          );
        })}
    </div>
  );
}
