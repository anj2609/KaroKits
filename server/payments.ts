import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { deleteSecret, getSecret, putSecret } from "./vault.ts";
import { DATA_DIR } from "./util.ts";

/**
 * Real payments for the apps clients build. Each client's app takes money into the client's
 * own gateway account (in their name, with their bank and KYC); Karo Kits never holds the money.
 *
 * Two ways to connect, same result:
 *  - own:     the client pastes their Razorpay keys in the Studio
 *  - managed: the client asks "set it up for me"; the Karo Kits team creates the client's
 *             account and pastes the keys from the team page (#/team/payments)
 *
 * The key secret and webhook secret live in the vault (pay-<projectId>); only the public
 * key id ever reaches a browser or the store app's blueprint.
 *
 * Providers sit behind one interface, so Cashfree, PhonePe or Stripe can be added later
 * without touching the apps.
 */

/* ------------------------------------------------------------------ */
/* Provider interface                                                  */
/* ------------------------------------------------------------------ */

export interface ProviderKeys {
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
}

export interface GatewayOrder {
  id: string;
  amount: number; // paise
  currency: string;
}

export interface Transfer {
  /** Linked account id, e.g. acc_XXXX (Razorpay Route) */
  account: string;
  /** paise */
  amount: number;
}

export interface PaymentProvider {
  id: "razorpay";
  name: string;
  /** "test" or "live", read from the key id */
  modeOf(keyId: string): "test" | "live";
  checkKeyShape(k: ProviderKeys): void;
  /** Make a real call to prove the keys work */
  verifyKeys(k: ProviderKeys): Promise<void>;
  createOrder(k: ProviderKeys, o: { amount: number; receipt: string; notes: Record<string, string>; transfers?: Transfer[] }): Promise<GatewayOrder>;
  /** The checkout's success callback is genuine (it can't be faked from the browser) */
  verifyCheckout(k: ProviderKeys, o: { orderId: string; paymentId: string; signature: string }): boolean;
  fetchPayment(k: ProviderKeys, paymentId: string): Promise<{ status: string; method: string; amount: number; orderId?: string; vpa?: string; card?: string; bank?: string; wallet?: string }>;
  refund(k: ProviderKeys, paymentId: string, amount?: number): Promise<{ id: string; amount: number; status: string }>;
  /** The webhook body was sent by the gateway */
  verifyWebhook(k: ProviderKeys, rawBody: string, signature: string): boolean;
}

export class PayError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const hmac = (secret: string, text: string) => createHmac("sha256", secret).update(text).digest("hex");
function sameHex(a: string, b: string) {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

/* ------------------------------------------------------------------ */
/* Razorpay                                                            */
/* ------------------------------------------------------------------ */

const RZP = "https://api.razorpay.com/v1";

async function rzp<T>(k: ProviderKeys, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${RZP}${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${k.keyId}:${k.keySecret}`).toString("base64")}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new PayError(502, "Couldn't reach Razorpay. Check the internet connection and try again.");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
  if (res.status === 401) throw new PayError(401, "Razorpay didn't accept these keys. Check the Key ID and Key Secret.");
  if (!res.ok) throw new PayError(res.status >= 500 ? 502 : 400, `Razorpay: ${json.error?.description ?? `error ${res.status}`}`);
  return json;
}

export const razorpay: PaymentProvider = {
  id: "razorpay",
  name: "Razorpay",
  modeOf: (keyId) => (keyId.startsWith("rzp_live_") ? "live" : "test"),
  checkKeyShape(k) {
    if (!/^rzp_(test|live)_[A-Za-z0-9]{8,}$/.test(k.keyId)) throw new PayError(400, "The Key ID starts with rzp_test_ or rzp_live_ (Razorpay Dashboard → Account & Settings → API Keys).");
    if (!/^[A-Za-z0-9]{12,}$/.test(k.keySecret)) throw new PayError(400, "Paste the Key Secret shown when the key was made. It's letters and digits.");
  },
  async verifyKeys(k) {
    await rzp(k, "GET", "/orders?count=1");
  },
  async createOrder(k, o) {
    const r = await rzp<{ id: string; amount: number; currency: string }>(k, "POST", "/orders", {
      amount: o.amount,
      currency: "INR",
      receipt: o.receipt.slice(0, 40),
      notes: o.notes,
      ...(o.transfers?.length ? { transfers: o.transfers.map((t) => ({ account: t.account, amount: t.amount, currency: "INR", on_hold: 0 })) } : {}),
    });
    return { id: r.id, amount: r.amount, currency: r.currency };
  },
  verifyCheckout(k, o) {
    return sameHex(hmac(k.keySecret, `${o.orderId}|${o.paymentId}`), o.signature);
  },
  async fetchPayment(k, paymentId) {
    const p = await rzp<{ status: string; method: string; amount: number; order_id?: string; vpa?: string; card?: { last4?: string; network?: string }; bank?: string; wallet?: string }>(k, "GET", `/payments/${encodeURIComponent(paymentId)}`);
    return { status: p.status, method: p.method, amount: p.amount, orderId: p.order_id, vpa: p.vpa, card: p.card?.last4 ? `${p.card.network ?? "Card"} ···· ${p.card.last4}` : undefined, bank: p.bank, wallet: p.wallet };
  },
  async refund(k, paymentId, amount) {
    const r = await rzp<{ id: string; amount: number; status: string }>(k, "POST", `/payments/${encodeURIComponent(paymentId)}/refund`, amount ? { amount } : {});
    return { id: r.id, amount: r.amount, status: r.status };
  },
  verifyWebhook(k, rawBody, signature) {
    return !!k.webhookSecret && !!signature && sameHex(hmac(k.webhookSecret, rawBody), signature);
  },
};

const PROVIDERS: Record<string, PaymentProvider> = { razorpay };

/* ------------------------------------------------------------------ */
/* Records                                                             */
/* ------------------------------------------------------------------ */

export interface SetupRequest {
  businessName: string;
  ownerName: string;
  phone: string;
  email: string;
  gst?: string;
  note?: string;
  requestedAt: number;
}

export interface PayAccount {
  projectId: string;
  appName: string;
  provider: "razorpay";
  /** who connected it: the client themselves, or the Karo Kits team for them */
  setup: "own" | "managed";
  /** "requested": the client asked the team to set it up and it isn't connected yet */
  status: "connected" | "requested";
  keyId?: string;
  mode?: "test" | "live";
  hasWebhook?: boolean;
  request?: SetupRequest;
  /** Marketplace kits: split each payment (Razorpay Route) */
  route?: { commissionPct: number; accounts: Record<string, string> };
  connectedAt?: number;
  updatedAt: number;
}

export interface PayRecord {
  id: string;
  projectId: string;
  orderId: string;
  paymentId?: string;
  /** rupees */
  amount: number;
  /** what the app calls it: "Order · 2 items" */
  label: string;
  status: "created" | "paid" | "failed" | "refunded" | "partly-refunded";
  method?: string;
  mode: "test" | "live";
  transfers?: Transfer[];
  refunds: { id: string; amount: number; at: number }[];
  createdAt: number;
  updatedAt: number;
}

interface Data {
  accounts: PayAccount[];
  payments: PayRecord[];
}

const FILE = resolve(DATA_DIR, "payments.json");
const data: Data = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as Data) : { accounts: [], payments: [] };
function save() {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 1));
  renameSync(`${FILE}.tmp`, FILE);
}

const PROJECT_RE = /^[A-Za-z0-9_-]{2,64}$/;
const secretName = (projectId: string) => `pay-${projectId}`;

function account(projectId: string): PayAccount | undefined {
  if (!PROJECT_RE.test(projectId)) throw new PayError(400, "Bad project id");
  return data.accounts.find((a) => a.projectId === projectId);
}
function keysFor(projectId: string): ProviderKeys {
  const raw = getSecret(secretName(projectId));
  if (!raw) throw new PayError(409, "Payments aren't connected for this app yet.");
  return JSON.parse(raw) as ProviderKeys;
}
function connected(projectId: string) {
  const a = account(projectId);
  if (!a || a.status !== "connected") throw new PayError(409, "Payments aren't connected for this app yet.");
  return { a, k: keysFor(projectId), p: PROVIDERS[a.provider] };
}

/** What a browser may see: never a secret */
export const publicAccount = (a: PayAccount | undefined) => a ?? null;

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export function getAccount(projectId: string) {
  const a = account(projectId);
  return { account: publicAccount(a), payments: data.payments.filter((p) => p.projectId === projectId).slice(-30).reverse() };
}

export async function connect(projectId: string, body: { keyId?: string; keySecret?: string; webhookSecret?: string; appName?: string; setup?: "own" | "managed" }) {
  const k: ProviderKeys = { keyId: (body.keyId ?? "").trim(), keySecret: (body.keySecret ?? "").trim(), webhookSecret: body.webhookSecret?.trim() || undefined };
  const p = razorpay;
  p.checkKeyShape(k);
  await p.verifyKeys(k);
  putSecret(secretName(projectId), JSON.stringify(k));
  const prev = account(projectId);
  const a: PayAccount = {
    ...(prev ?? { projectId, appName: body.appName ?? "App", provider: "razorpay", updatedAt: 0 }),
    appName: body.appName ?? prev?.appName ?? "App",
    setup: body.setup ?? prev?.setup ?? "own",
    status: "connected",
    keyId: k.keyId,
    mode: p.modeOf(k.keyId),
    hasWebhook: !!k.webhookSecret,
    connectedAt: Date.now(),
    updatedAt: Date.now(),
  };
  data.accounts = [...data.accounts.filter((x) => x.projectId !== projectId), a];
  save();
  return publicAccount(a);
}

export function requestSetup(projectId: string, body: Partial<SetupRequest> & { appName?: string }) {
  const req: SetupRequest = {
    businessName: (body.businessName ?? "").trim().slice(0, 120),
    ownerName: (body.ownerName ?? "").trim().slice(0, 120),
    phone: (body.phone ?? "").replace(/[^\d+]/g, "").slice(0, 15),
    email: (body.email ?? "").trim().slice(0, 120),
    gst: body.gst?.trim().toUpperCase().slice(0, 15) || undefined,
    note: body.note?.trim().slice(0, 500) || undefined,
    requestedAt: Date.now(),
  };
  if (!req.businessName || !req.ownerName) throw new PayError(400, "Add the business name and the owner's name.");
  if (!/^\+?\d{10,13}$/.test(req.phone)) throw new PayError(400, "Add a mobile number we can call (10 digits).");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(req.email)) throw new PayError(400, "Add an email address.");
  const prev = account(projectId);
  if (prev?.status === "connected") throw new PayError(409, "Payments are already connected for this app.");
  const a: PayAccount = { projectId, appName: body.appName ?? prev?.appName ?? "App", provider: "razorpay", setup: "managed", status: "requested", request: req, updatedAt: Date.now() };
  data.accounts = [...data.accounts.filter((x) => x.projectId !== projectId), a];
  save();
  return publicAccount(a);
}

/** For the team page: every "set it up for me" request, newest first */
export const setupRequests = () =>
  data.accounts.filter((a) => a.setup === "managed").sort((a, b) => (a.status === b.status ? b.updatedAt - a.updatedAt : a.status === "requested" ? -1 : 1));

export function setRoute(projectId: string, body: { commissionPct?: number; accounts?: Record<string, string> } | null) {
  const a = account(projectId);
  if (!a) throw new PayError(404, "Connect payments first.");
  if (!body) delete a.route;
  else {
    const pct = Number(body.commissionPct ?? 0);
    if (!(pct >= 0 && pct <= 90)) throw new PayError(400, "Commission must be between 0 and 90%.");
    const accounts: Record<string, string> = {};
    for (const [partner, acc] of Object.entries(body.accounts ?? {})) {
      const v = String(acc).trim();
      if (!v) continue;
      if (!/^acc_[A-Za-z0-9]{8,}$/.test(v)) throw new PayError(400, `${partner}: a linked account id looks like acc_XXXXXXXXXXXXXX (Razorpay → Route → Linked accounts).`);
      accounts[partner] = v;
    }
    a.route = { commissionPct: pct, accounts };
  }
  a.updatedAt = Date.now();
  save();
  return publicAccount(a);
}

export function disconnect(projectId: string) {
  account(projectId);
  deleteSecret(secretName(projectId));
  data.accounts = data.accounts.filter((a) => a.projectId !== projectId);
  save();
  return null;
}

let seq = 0;
const newId = () => `kp_${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, "0")}`;

/** Start a payment: the app then opens the gateway's checkout with the returned order */
export async function createOrder(projectId: string, body: { amount?: number; label?: string; partner?: string }) {
  const { a, k, p } = connected(projectId);
  const rupees = Math.round(Number(body.amount) * 100) / 100;
  if (!(rupees >= 1 && rupees <= 500000)) throw new PayError(400, "The amount must be between ₹1 and ₹5,00,000.");
  const paise = Math.round(rupees * 100);
  const id = newId();
  // marketplace: the partner's share goes straight to their linked account, the commission stays with the app owner
  let transfers: Transfer[] | undefined;
  const partnerAcc = body.partner && a.route?.accounts[body.partner];
  if (partnerAcc) transfers = [{ account: partnerAcc, amount: Math.floor((paise * (100 - a.route!.commissionPct)) / 100) }];
  const label = (body.label ?? "Payment").slice(0, 80);
  const order = await p.createOrder(k, { amount: paise, receipt: id, notes: { app: a.appName.slice(0, 60), item: label, kk: id }, transfers });
  const rec: PayRecord = { id, projectId, orderId: order.id, amount: rupees, label, status: "created", mode: a.mode ?? "test", transfers, refunds: [], createdAt: Date.now(), updatedAt: Date.now() };
  data.payments.push(rec);
  if (data.payments.length > 5000) data.payments = data.payments.slice(-5000);
  save();
  return { orderId: order.id, keyId: k.keyId, amount: order.amount, currency: order.currency, mode: rec.mode };
}

const methodLabel = (pay: Awaited<ReturnType<PaymentProvider["fetchPayment"]>>) =>
  pay.method === "upi" ? `UPI${pay.vpa ? ` · ${pay.vpa}` : ""}` : pay.method === "card" ? pay.card ?? "Card" : pay.method === "wallet" ? `Wallet${pay.wallet ? ` · ${pay.wallet}` : ""}` : pay.method === "netbanking" ? `Net banking${pay.bank ? ` · ${pay.bank}` : ""}` : pay.method;

/** The checkout said "paid": prove it with the signature, then ask the gateway */
export async function verify(projectId: string, body: { orderId?: string; paymentId?: string; signature?: string }) {
  const { k, p } = connected(projectId);
  const rec = data.payments.find((r) => r.projectId === projectId && r.orderId === body.orderId);
  if (!rec || !body.paymentId || !body.signature) throw new PayError(400, "Unknown payment");
  if (!p.verifyCheckout(k, { orderId: rec.orderId, paymentId: body.paymentId, signature: body.signature })) {
    rec.status = "failed";
    rec.updatedAt = Date.now();
    save();
    throw new PayError(400, "This payment couldn't be verified, so it wasn't accepted.");
  }
  const pay = await p.fetchPayment(k, body.paymentId);
  rec.paymentId = body.paymentId;
  rec.method = methodLabel(pay);
  rec.status = pay.status === "captured" || pay.status === "authorized" ? "paid" : pay.status === "failed" ? "failed" : rec.status;
  rec.updatedAt = Date.now();
  save();
  if (rec.status !== "paid") throw new PayError(402, "The payment didn't go through. No money was taken.");
  return { paymentId: rec.paymentId, method: rec.method, amount: rec.amount, mode: rec.mode };
}

export async function refund(projectId: string, body: { paymentId?: string; amount?: number }) {
  const { k, p } = connected(projectId);
  const rec = data.payments.find((r) => r.projectId === projectId && r.paymentId === body.paymentId);
  if (!rec) throw new PayError(404, "Unknown payment");
  const refunded = rec.refunds.reduce((s, r) => s + r.amount, 0);
  const left = Math.round((rec.amount - refunded) * 100) / 100;
  if (left <= 0) return { refunded: 0, status: rec.status };
  const rupees = body.amount ? Math.min(left, Math.round(Number(body.amount) * 100) / 100) : left;
  const r = await p.refund(k, rec.paymentId!, Math.round(rupees * 100));
  rec.refunds.push({ id: r.id, amount: r.amount / 100, at: Date.now() });
  rec.status = rec.refunds.reduce((s, x) => s + x.amount, 0) >= rec.amount ? "refunded" : "partly-refunded";
  rec.updatedAt = Date.now();
  save();
  return { refunded: r.amount / 100, status: rec.status };
}

/**
 * Razorpay webhook (Dashboard → Webhooks → URL https://<your server>/api/pay-webhook/<projectId>).
 * Catches payments whose app closed before it could report back, failures and refunds made
 * from the Razorpay dashboard. Needs this server reachable from the internet.
 */
export function webhook(projectId: string, rawBody: string, signature: string) {
  const a = account(projectId);
  if (!a || a.status !== "connected") throw new PayError(404, "Unknown app");
  const k = keysFor(projectId);
  if (!PROVIDERS[a.provider].verifyWebhook(k, rawBody, signature)) throw new PayError(400, "Bad signature");
  const ev = JSON.parse(rawBody) as {
    event: string;
    payload: { payment?: { entity: { id: string; order_id?: string; status: string; method: string; vpa?: string } }; refund?: { entity: { id: string; payment_id: string; amount: number } } };
  };
  const pay = ev.payload.payment?.entity;
  const rec = pay ? data.payments.find((r) => r.projectId === projectId && r.orderId === pay.order_id) : undefined;
  if (rec && pay) {
    if (ev.event === "payment.captured" || ev.event === "order.paid") (rec.status = "paid"), (rec.paymentId = pay.id), (rec.method ??= pay.method === "upi" && pay.vpa ? `UPI · ${pay.vpa}` : pay.method);
    if (ev.event === "payment.failed" && rec.status === "created") rec.status = "failed";
  }
  const ref = ev.payload.refund?.entity;
  if (ev.event.startsWith("refund.") && ref) {
    const r = data.payments.find((x) => x.projectId === projectId && x.paymentId === ref.payment_id);
    if (r && !r.refunds.some((x) => x.id === ref.id)) {
      r.refunds.push({ id: ref.id, amount: ref.amount / 100, at: Date.now() });
      r.status = r.refunds.reduce((s, x) => s + x.amount, 0) >= r.amount ? "refunded" : "partly-refunded";
    }
  }
  if (rec) rec.updatedAt = Date.now();
  save();
  return { ok: true };
}
