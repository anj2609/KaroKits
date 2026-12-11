import type { LocalAdapter, Row } from "../engine/store";

/* A reader account inside a kit preview: sign up once on this device, after that only log in.
   Kept in the app's own on-device data (the same store as orders and bookings). The password is never
   stored, only a SHA-256 hash of it, so "wrong password" works without keeping the password. */

export type Provider = "google" | "linkedin" | "x" | "email";
export const PROVIDER_NAME: Record<Provider, string> = { google: "Google", linkedin: "LinkedIn", x: "X (Twitter)", email: "email" };

export interface Account extends Row {
  name: string;
  email: string;
  /** How the account was created, plus any provider linked later */
  providers: Provider[];
  pwHash?: string;
}
interface Session extends Row {
  accountId: string;
  via: Provider;
}

export const accountOf = (db: LocalAdapter) => (db.list("accounts")[0] as Account | undefined) ?? null;
export function sessionOf(db: LocalAdapter) {
  const s = db.list("session")[0] as Session | undefined;
  const a = accountOf(db);
  return s && a && s.accountId === a.id ? { account: a, via: s.via } : null;
}
/** Plus is its own paid membership: active once its checkout has completed */
export const plusOf = (db: LocalAdapter) =>
  db.list("activity").find((r) => r.kind === "Subscription" && /plus/i.test(String(r.title)) && r.status !== "cancelled") ?? null;

export async function hashPw(pw: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`karokits:${pw}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function startSession(db: LocalAdapter, a: Account, via: Provider) {
  for (const s of db.list("session")) db.remove("session", s.id);
  db.insert<Session>("session", { accountId: a.id, via });
}
export function logOut(db: LocalAdapter) {
  for (const s of db.list("session")) db.remove("session", s.id);
}

export const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

/** Buttons such as "Sign up free to read", "Log in" or "Get Plus" go to the right screen for who's using the app. */
export function authRoute(db: LocalAdapter, label: string, screenIds: string[]): { to: string; note?: string } | null {
  if (!screenIds.includes("signup") || !screenIds.includes("login")) return null;
  const l = label.trim();
  const signedIn = !!sessionOf(db);
  const hasAccount = !!accountOf(db);
  if (/^(log ?in|sign ?in)\b/i.test(l)) return signedIn ? null : { to: "login" };
  if (/^sign ?up$|^sign ?up( free)? to read$|^sign ?up with \w+$|^create (a |your )?(free )?account$/i.test(l)) {
    if (signedIn) return { to: "account", note: "You're already logged in" };
    return hasAccount ? { to: "login", note: "You already have an account on this device. Log in instead" } : { to: "signup" };
  }
  // Plus needs a free account first; the membership itself is a separate checkout
  if (/plus|membership/i.test(l) && /^(get|join|start|buy|upgrade)\b/i.test(l) && !signedIn) {
    return hasAccount ? { to: "login", note: "Log in first, then get Plus" } : { to: "signup", note: "Create your free account first, then get Plus" };
  }
  if (/plus|membership/i.test(l) && /^(get|join|start|buy|upgrade)\b/i.test(l) && plusOf(db)) return { to: "account", note: "⭐ You're already a Plus member" };
  return null;
}
