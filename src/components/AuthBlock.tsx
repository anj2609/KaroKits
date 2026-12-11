import { useState, type ReactNode } from "react";
import type { Block } from "../catalog/types";
import { useData, type LocalAdapter } from "../engine/store";
import { PROVIDER_NAME, accountOf, hashPw, isEmail, logOut, plusOf, sessionOf, startSession, type Account, type Provider } from "../runtime/account";
import { useLive } from "../runtime/live";
import { usePlay } from "./Play";

type AuthB = Extract<Block, { type: "auth" }>;
type Social = Exclude<Provider, "email">;

/* Brand marks drawn inline (no brand icon set in lucide) */
const MARK: Record<Social, ReactNode> = {
  google: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  ),
  linkedin: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="4" fill="#0A66C2" />
      <path fill="#fff" d="M7.1 9.5H4.6V19h2.5V9.5zM5.9 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM19.4 13.6c0-2.6-1.4-4.3-3.6-4.3-1.2 0-2.1.6-2.5 1.3V9.5h-2.4V19h2.5v-5c0-1.2.5-2 1.6-2s1.6.9 1.6 2v5h2.5v-5.4z" />
    </svg>
  ),
  x: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="5" fill="#000" />
      <path fill="#fff" d="M13.3 10.8 18.6 5h-1.3l-4.6 5-3.6-5H5l5.5 7.7L5 19h1.3l4.8-5.3 3.9 5.3H19l-5.7-8.2zm-1.7 1.9-.6-.8-4.4-6h1.9l3.6 4.9.6.8 4.6 6.3h-1.9l-3.8-5.2z" />
    </svg>
  ),
};

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export function AuthBlock({ b }: { b: AuthB }) {
  const live = useLive();
  if (!live) return <AuthStatic b={b} />;
  return <AuthLive b={b} db={live.db} />;
}

/** Thumbnails and the editor: the form as it looks, without behaviour */
function AuthStatic({ b }: { b: AuthB }) {
  if (b.mode === "account")
    return (
      <div className="au-card au-out">
        <b>{b.title ?? "Join free"}</b>
        <small>{b.subtitle}</small>
        <span className="dv-button au-primary">Create free account</span>
        <span className="au-ghost">Log in</span>
      </div>
    );
  return (
    <div className="au-card">
      {b.title && <b className="au-title">{b.title}</b>}
      {b.subtitle && <small className="au-sub">{b.subtitle}</small>}
      {(b.providers ?? []).map((p) => (
        <span key={p} className="au-social">
          <i className="au-mark">{MARK[p]}</i>Continue with {PROVIDER_NAME[p]}
        </span>
      ))}
    </div>
  );
}

function AuthLive({ b, db: raw }: { b: AuthB; db: LocalAdapter }) {
  const appName = useLive()?.app.name ?? "the app";
  const db = useData(raw);
  const play = usePlay();
  const session = sessionOf(db);
  const account = accountOf(db);
  const plus = plusOf(db);
  const [via, setVia] = useState<Social | null>(null); // provider step
  const [v, setV] = useState({ name: "", email: "", pw: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  const welcome = (a: Account, p: Provider, first: boolean) => {
    startSession(db, a, p);
    setVia(null);
    setV({ name: "", email: "", pw: "" });
    play.flash(first ? `🎉 Welcome to ${appName}, ${a.name.split(" ")[0]}` : `👋 Welcome back, ${a.name.split(" ")[0]}`);
    play.go?.("account");
  };

  /* ---------- You tab: who's logged in, plan, log out ---------- */
  if (b.mode === "account") {
    if (!session)
      return (
        <div className="au-card au-out">
          <span className="au-avatar is-empty">👤</span>
          <b>{account ? "You're logged out" : (b.title ?? `Join ${appName} free`)}</b>
          <small>{account ? `Log in as ${account.email} to see your saved stories and newsletters.` : b.subtitle}</small>
          {account ? (
            <button className="dv-button au-primary" onClick={() => play.go?.("login")}>Log in</button>
          ) : (
            <>
              <button className="dv-button au-primary" onClick={() => play.go?.("signup")}>Create free account</button>
              <button className="au-ghost" onClick={() => play.go?.("login")}>I already have an account · Log in</button>
            </>
          )}
        </div>
      );
    const a = session.account;
    return (
      <div className="au-card au-in">
        <div className="au-who">
          <span className="au-avatar">{initials(a.name)}</span>
          <div>
            <b>{a.name}</b>
            <small>{a.email}</small>
            <small className="au-via">
              {session.via !== "email" && <i className="au-mark sm">{MARK[session.via]}</i>}Logged in with {PROVIDER_NAME[session.via]}
            </small>
          </div>
          <span className={`au-plan${plus ? " is-plus" : ""}`}>{plus ? "Plus" : "Free"}</span>
        </div>
        {plus ? (
          <div className="au-plus-on">
            <b>⭐ Plus is active</b>
            <small>{String((plus.details as Record<string, string> | undefined)?.Plan ?? "")} plan{(plus.details as Record<string, string> | undefined)?.Renews ? ` · renews ${(plus.details as Record<string, string>).Renews}` : ""}</small>
          </div>
        ) : (
          <button className="au-upsell" onClick={() => play.go?.("plus")}>
            <b>Get Plus</b>
            <small>Members-only extras, as a separate membership.</small>
          </button>
        )}
        <button
          className="au-ghost"
          onClick={() => {
            logOut(db);
            play.flash("Logged out. Log in any time with the same account");
          }}
        >
          Log out
        </button>
      </div>
    );
  }

  /* ---------- already logged in on sign up / log in ---------- */
  if (session)
    return (
      <div className="au-card au-out">
        <span className="au-avatar">{initials(session.account.name)}</span>
        <b>You're logged in as {session.account.name}</b>
        <small>{session.account.email}</small>
        <button className="dv-button au-primary" onClick={() => play.go?.("account")}>Go to your account</button>
      </div>
    );

  /* ---------- sign up only once: an account already exists here ---------- */
  if (b.mode === "signup" && account)
    return (
      <div className="au-card au-out">
        <span className="au-avatar">{initials(account.name)}</span>
        <b>You already have an account</b>
        <small>
          {account.email} signed up with {PROVIDER_NAME[account.providers[0] ?? "email"]}. You only sign up once; from now on, just log in.
        </small>
        <button className="dv-button au-primary" onClick={() => play.go?.("login")}>Log in</button>
      </div>
    );

  /* ---------- the provider step (stands in for the Google / LinkedIn / X window) ---------- */
  if (via) {
    const known = b.mode === "login" && account?.providers.includes(via);
    const go = async () => {
      const e: Record<string, string> = {};
      if (!known) {
        if (b.mode === "signup" && v.name.trim().length < 2) e.name = "Enter your name";
        if (!isEmail(v.email)) e.email = `Enter the email on your ${PROVIDER_NAME[via]} account`;
      }
      setErr(e);
      if (Object.keys(e).length) return;
      if (b.mode === "signup") {
        const a = db.insert<Account>("accounts", { name: v.name.trim(), email: v.email.trim().toLowerCase(), providers: [via] });
        return welcome(a, via, true);
      }
      if (!account) return setErr({ email: `There's no ${appName} account yet. Create one first` });
      if (!known && account.email !== v.email.trim().toLowerCase()) return setErr({ email: `This ${PROVIDER_NAME[via]} account isn't linked to a ${appName} account` });
      if (!known) db.update("accounts", account.id, { providers: [...account.providers, via] });
      welcome(account, via, false);
    };
    return (
      <div className="au-card">
        <div className="au-step-head">
          <i className="au-mark lg">{MARK[via]}</i>
          <b>{b.mode === "signup" ? `Sign up with ${PROVIDER_NAME[via]}` : `Log in with ${PROVIDER_NAME[via]}`}</b>
          <small>{appName} will get your name and email address. It never posts for you.</small>
        </div>
        {known ? (
          <div className="au-continue">
            <span className="au-avatar">{initials(account!.name)}</span>
            <div>
              <b>{account!.name}</b>
              <small>{account!.email}</small>
            </div>
          </div>
        ) : (
          <>
            {b.mode === "signup" && <Input label="Full name" value={v.name} onChange={set("name")} error={err.name} />}
            <Input label={`${PROVIDER_NAME[via]} email`} type="email" value={v.email} onChange={set("email")} error={err.email} />
          </>
        )}
        <button className="dv-button au-primary" onClick={go}>
          {known ? `Continue as ${account!.name.split(" ")[0]}` : "Continue"}
        </button>
        <button className="au-ghost" onClick={() => (setVia(null), setErr({}))}>Back</button>
      </div>
    );
  }

  /* ---------- sign up / log in with email ---------- */
  const submit = async () => {
    const e: Record<string, string> = {};
    if (b.mode === "signup" && v.name.trim().length < 2) e.name = "Enter your name";
    if (!isEmail(v.email)) e.email = "Enter a valid email";
    if (v.pw.length < 8) e.pw = b.mode === "signup" ? "Use at least 8 characters" : "Enter your password";
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const h = await hashPw(v.pw);
    setBusy(false);
    const email = v.email.trim().toLowerCase();
    if (b.mode === "signup") {
      const a = db.insert<Account>("accounts", { name: v.name.trim(), email, providers: ["email"], pwHash: h });
      return welcome(a, "email", true);
    }
    if (!account || account.email !== email) return setErr({ email: "No account with this email. Check it, or create an account" });
    if (!account.pwHash) return setErr({ pw: `This account uses ${PROVIDER_NAME[account.providers[0] ?? "google"]}. Log in with that button above` });
    if (account.pwHash !== h) return setErr({ pw: "Wrong password. Try again or reset it" });
    welcome(account, "email", false);
  };

  return (
    <div className="au-card">
      {b.title && <b className="au-title">{b.title}</b>}
      {b.subtitle && <small className="au-sub">{b.subtitle}</small>}
      {b.mode === "login" && !account && <p className="au-note">There's no account on this device yet. Create one first; you only sign up once.</p>}
      <div className="au-socials">
        {(b.providers ?? ["google", "linkedin", "x"]).map((p) => (
          <button key={p} className="au-social" onClick={() => (setVia(p), setErr({}))}>
            <i className="au-mark">{MARK[p]}</i>
            {b.mode === "signup" ? "Sign up" : "Log in"} with {PROVIDER_NAME[p]}
          </button>
        ))}
      </div>
      <div className="au-or"><span>or with email</span></div>
      {b.mode === "signup" && <Input label="Full name" value={v.name} onChange={set("name")} error={err.name} />}
      <Input label="Email" type="email" value={v.email} onChange={set("email")} error={err.email} />
      <Input label="Password" type="password" value={v.pw} onChange={set("pw")} error={err.pw} hint={b.mode === "signup" ? "At least 8 characters" : undefined} />
      {b.mode === "login" && (
        <button className="au-link au-right" onClick={() => play.flash(isEmail(v.email) ? `📧 Password reset link sent to ${v.email.trim()}` : "Enter your email above, then tap Forgot password")}>
          Forgot password?
        </button>
      )}
      <button className="dv-button au-primary" disabled={busy} onClick={submit}>
        {b.mode === "signup" ? "Create free account" : "Log in"}
      </button>
      {b.mode === "signup" && <small className="au-fine">By signing up you agree to the Terms and Privacy policy. The account is free; Plus is a separate membership.</small>}
      <p className="au-switch">
        {b.mode === "signup" ? "Already have an account?" : `New to ${appName}?`}{" "}
        <button className="au-link" onClick={() => play.go?.(b.mode === "signup" ? "login" : "signup")}>
          {b.mode === "signup" ? "Log in" : "Create a free account"}
        </button>
      </p>
    </div>
  );
}

function Input({ label, error, hint, ...p }: { label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`au-field${error ? " has-err" : ""}`}>
      <span>{label}</span>
      <input {...p} autoComplete="off" spellCheck={false} />
      {error ? <em>{error}</em> : hint ? <small>{hint}</small> : null}
    </label>
  );
}
