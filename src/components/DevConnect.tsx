import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BUNDLE_MIN, BUNDLE_OFF, QUESTIONS, SERVICES, questionsFor, quote, recommend, rupees, toggle, type Answers, type ServiceId } from "../lib/devPlans";
import { ApiError, call } from "../lib/publishApi";

type Prefer = "whatsapp" | "call" | "email" | "video";
const PREFER: { id: Prefer; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "call", label: "Phone call" },
  { id: "video", label: "Video call" },
  { id: "email", label: "Email" },
];
const GROUPS = ["Build", "Connect", "Launch", "After launch"] as const;

/**
 * "Want more? Talk to a developer": a short questionnaire builds one package with one price
 * (no per-change fees). Every service can be switched on or off. Requests land on #/team/developers.
 */
export function DevConnectButton({ appName, projectId, className = "btn btn-ghost btn-sm", label = "🧑‍💻 Talk to a developer" }: { appName?: string; projectId?: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)} title="Need more customisation? A developer can build it">
        {label}
      </button>
      {open && <DevConnectModal appName={appName} projectId={projectId} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A wide call-to-action card, for the home and kit pages */
export function DevConnectCard({ appName, projectId }: { appName?: string; projectId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="devc-card">
      <div className="devc-card-text">
        <b>Want more customisation than the Studio offers?</b>
        <span>Answer 6 quick questions and get one package with one price for everything you need: custom screens, integrations, app-store launch and support.</span>
      </div>
      <button className="btn btn-dark" onClick={() => setOpen(true)}>🧑‍💻 Talk to a developer</button>
      {open && <DevConnectModal appName={appName} projectId={projectId} onClose={() => setOpen(false)} />}
    </div>
  );
}

type Step = { k: "intro" } | { k: "q"; i: number } | { k: "package" } | { k: "contact"; chat?: boolean } | { k: "done"; chat?: boolean };

export function DevConnectModal({ appName, projectId, onClose }: { appName?: string; projectId?: string; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ k: "intro" });
  const [answers, setAnswers] = useState<Answers>({});
  // the latest answers, for the auto-advance that runs just after a tap
  const answersRef = useRef<Answers>({});
  answersRef.current = answers;
  const [on, setOn] = useState<Set<ServiceId>>(new Set(["kickoff"]));
  const [form, setForm] = useState({ name: "", phone: "", email: "", need: "", prefer: "whatsapp" as Prefer });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const qs = questionsFor(answers);
  const q = useMemo(() => quote(on), [on]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const answer = (qid: string, cid: string, multi?: boolean) => {
    const a = answersRef.current;
    const cur = a[qid] ?? [];
    const next = { ...a, [qid]: multi ? (cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid]) : [cid] };
    answersRef.current = next;
    setAnswers(next);
  };
  const nextQ = (i: number) => {
    const a = answersRef.current;
    const list = questionsFor(a);
    if (i + 1 < list.length) setStep({ k: "q", i: i + 1 });
    else {
      setOn(recommend(a));
      setStep({ k: "package" });
    }
  };

  const send = async (chat?: boolean) => {
    setBusy(true);
    setErr("");
    try {
      const summary = QUESTIONS.filter((x) => answers[x.id]?.length).map((x) => `${x.title} ${x.choices.filter((c) => answers[x.id].includes(c.id)).map((c) => c.label).join(", ")}`);
      await call("POST", "/dev-requests", {
        ...form,
        plan: chat ? "chat" : "package",
        services: chat ? [] : [...on],
        once: chat ? 0 : q.once,
        monthly: chat ? 0 : q.monthly,
        saving: chat ? 0 : q.saving,
        answers: summary,
        appName,
        projectId,
      });
      setStep({ k: "done", chat });
    } catch (e) {
      setErr((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (step.k === "intro") {
    body = (
      <div className="devc-intro">
        <h2>Need more customisation?</h2>
        <p>A Karo Kits developer can build what the Studio can't. Answer a few questions and we'll put together <b>one package with one price</b>: no paying again for every change.</p>
        <div className="devc-intro-opts">
          <button className="devc-opt is-main" onClick={() => setStep({ k: "q", i: 0 })}>
            <span className="devc-ic">🧩</span>
            <b>Build my package</b>
            <small>6 quick questions · about 1 minute</small>
            <span className="devc-cta">Start →</span>
          </button>
          <button className="devc-opt" onClick={() => (setForm((f) => ({ ...f, prefer: "whatsapp" })), setStep({ k: "contact", chat: true }))}>
            <span className="devc-ic">💬</span>
            <b>Not sure yet? Free quick chat</b>
            <small>A developer replies on WhatsApp or email within a working day</small>
            <span className="devc-cta">Ask a question →</span>
          </button>
        </div>
      </div>
    );
  } else if (step.k === "q") {
    const cur = qs[step.i];
    const picked = answers[cur.id] ?? [];
    body = (
      <div className="devc-q">
        <div className="devc-progress">
          <span style={{ width: `${((step.i + 1) / qs.length) * 100}%` }} />
        </div>
        <small className="devc-qn">
          Question {step.i + 1} of {qs.length}
        </small>
        <h2>{cur.title}</h2>
        {cur.hint && <p className="devc-qhint">{cur.hint}</p>}
        <div className="devc-choices">
          {cur.choices.map((c) => {
            const sel = picked.includes(c.id);
            return (
              <button
                key={c.id}
                className={`devc-choice${sel ? " is-on" : ""}${cur.multi ? " is-multi" : ""}`}
                onClick={() => {
                  answer(cur.id, c.id, cur.multi);
                  if (!cur.multi) setTimeout(() => nextQ(step.i), 160);
                }}
              >
                <i>{sel ? "✓" : ""}</i>
                <span>
                  <b>{c.label}</b>
                  {c.hint && <small>{c.hint}</small>}
                </span>
              </button>
            );
          })}
        </div>
        <div className="devc-nav">
          <button className="devc-back-link" onClick={() => setStep(step.i ? { k: "q", i: step.i - 1 } : { k: "intro" })}>← Back</button>
          {cur.multi && (
            <button className="btn btn-dark" onClick={() => nextQ(step.i)}>
              {picked.length ? "Next →" : "None of these →"}
            </button>
          )}
        </div>
      </div>
    );
  } else if (step.k === "package") {
    const toNext = BUNDLE_MIN - q.paidCount;
    body = (
      <div className="devc-pkg">
        <div className="devc-pkg-list">
          <button className="devc-back-link" onClick={() => setStep({ k: "q", i: qs.length - 1 })}>← Change answers</button>
          <h2>Your package</h2>
          <p className="devc-qhint">We've picked these from your answers. Switch anything on or off and the price updates.</p>
          {GROUPS.map((g) => (
            <div key={g} className="devc-group">
              <h3>{g}</h3>
              {SERVICES.filter((s) => s.group === g).map((s) => {
                const sel = on.has(s.id);
                return (
                  <button key={s.id} className={`devc-svc${sel ? " is-on" : ""}${s.included ? " is-locked" : ""}`} onClick={() => setOn((cur) => toggle(cur, s.id))} disabled={s.included}>
                    <i className={s.oneOf ? "is-radio" : ""}>{sel ? "✓" : ""}</i>
                    <span className="devc-svc-ic">{s.icon}</span>
                    <span className="devc-svc-t">
                      <b>{s.name}</b>
                      <small>{s.detail}</small>
                    </span>
                    <em>{s.included ? "Included" : `${rupees(s.price)}${s.billing === "monthly" ? "/mo" : ""}`}</em>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <aside className="devc-sum">
          <span className="devc-sum-k">One price, everything included</span>
          <div className="devc-sum-row">
            <span>One-time</span>
            <b>{rupees(q.once)}</b>
          </div>
          {q.saving > 0 && (
            <div className="devc-sum-save">
              <s>{rupees(q.onceList)}</s> · you save {rupees(q.saving)} ({Math.round(BUNDLE_OFF * 100)}% bundle)
            </div>
          )}
          {q.saving === 0 && toNext > 0 && q.paidCount > 0 && (
            <div className="devc-sum-hint">Add {toNext} more service{toNext > 1 ? "s" : ""} to save {Math.round(BUNDLE_OFF * 100)}% on the one-time price.</div>
          )}
          <div className="devc-sum-row">
            <span>Monthly</span>
            <b>{q.monthly ? `${rupees(q.monthly)}/mo` : "₹0"}</b>
          </div>
          <ul>
            <li>No charge per change: everything picked is covered</li>
            <li>Pay 50% to start, 50% when it's live</li>
            <li>Cancel the monthly plan any time</li>
          </ul>
          <button className="btn btn-dark devc-send" onClick={() => setStep({ k: "contact" })}>
            {q.once || q.monthly ? "Get this package →" : "Book the free kick-off call →"}
          </button>
          <small className="devc-foot">Prices include GST. Your developer confirms the scope on the kick-off call before you pay anything.</small>
        </aside>
      </div>
    );
  } else if (step.k === "contact") {
    const chat = step.chat;
    body = (
      <div className="devc-form">
        <button className="devc-back-link" onClick={() => setStep(chat ? { k: "intro" } : { k: "package" })}>← Back</button>
        <div className="devc-picked">
          <span className="devc-ic">{chat ? "💬" : "🧩"}</span>
          <div>
            <b>{chat ? "Free quick chat" : "Your package"}</b>
            <small>
              {chat
                ? "Free · no commitment"
                : `${on.size - 1} service${on.size - 1 === 1 ? "" : "s"} · ${rupees(q.once)} one-time${q.monthly ? ` + ${rupees(q.monthly)}/mo` : ""}`}
            </small>
          </div>
        </div>
        <label>
          Your name
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
        </label>
        <div className="devc-row">
          <label>
            Mobile number
            <input value={form.phone} inputMode="tel" placeholder="10-digit mobile" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label>
            <span>Email <small>(optional)</small></span>
            <input value={form.email} type="email" onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
        </div>
        <label>
          <span>
            {chat ? "What would you like to ask?" : "Anything else we should know?"} {!chat && <small>(optional)</small>}
          </span>
          <textarea rows={3} value={form.need} placeholder={chat ? "e.g. Can my app sync with my billing software?" : "e.g. I'd like it live before Diwali"} onChange={(e) => setForm({ ...form, need: e.target.value })} />
        </label>
        <div className="devc-prefer">
          <span>Best way to reach you</span>
          <div>
            {PREFER.map((x) => (
              <button key={x.id} className={form.prefer === x.id ? "is-on" : ""} onClick={() => setForm({ ...form, prefer: x.id })}>
                {x.label}
              </button>
            ))}
          </div>
        </div>
        {err && <div className="devc-err">{err}</div>}
        <button className="btn btn-dark devc-send" disabled={busy} onClick={() => send(chat)}>
          {busy ? "Sending…" : chat ? "Send question" : "Request this package"}
        </button>
      </div>
    );
  } else {
    body = (
      <div className="devc-done">
        <span>✅</span>
        <h2>{step.chat ? "Question sent" : "Package requested"}</h2>
        <p>
          A developer will reach you by <b>{PREFER.find((x) => x.id === form.prefer)?.label}</b> within one working day
          {step.chat ? "." : <> to book your free kick-off call{appName ? <> for <b>{appName}</b></> : null}. Nothing is charged until you've agreed the scope.</>}
        </p>
        <button className="btn btn-dark" onClick={onClose}>Done</button>
      </div>
    );
  }

  return createPortal(
    <div className="devc-back" onClick={onClose}>
      <div className={`devc devc-${step.k}`} role="dialog" aria-modal="true" aria-label="Talk to a developer" onClick={(e) => e.stopPropagation()}>
        <button className="devc-x" onClick={onClose} aria-label="Close">✕</button>
        {body}
      </div>
    </div>,
    document.body,
  );
}
