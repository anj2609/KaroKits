import type { Project } from "./project";
import { call } from "./publishApi";

/**
 * Real payments in the apps clients build (server/payments.ts does the gateway work).
 * The browser only ever holds the public key id; the secret stays on the server.
 *
 * Flow for one payment:
 *   1. app → server: createOrder(amount)      server → Razorpay: create order
 *   2. app opens Razorpay Checkout            customer pays with UPI / card / wallet / net banking
 *   3. app → server: verify(signature)        server checks the signature and asks Razorpay
 *   4. the app records the order as paid, with the payment id (used for refunds)
 */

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
  setup: "own" | "managed";
  status: "connected" | "requested";
  keyId?: string;
  mode?: "test" | "live";
  hasWebhook?: boolean;
  request?: SetupRequest;
  route?: { commissionPct: number; accounts: Record<string, string> };
  connectedAt?: number;
  updatedAt: number;
}

export interface PayRecord {
  id: string;
  orderId: string;
  paymentId?: string;
  amount: number;
  label: string;
  status: "created" | "paid" | "failed" | "refunded" | "partly-refunded";
  method?: string;
  mode: "test" | "live";
  refunds: { id: string; amount: number; at: number }[];
  createdAt: number;
}

const P = (projectId: string, action = "") => `/payments/${encodeURIComponent(projectId)}${action ? `/${action}` : ""}`;

export const payApi = {
  get: (projectId: string) => call<{ account: PayAccount | null; payments: PayRecord[] }>("GET", P(projectId)),
  connect: (projectId: string, body: { keyId: string; keySecret: string; webhookSecret?: string; appName: string; setup: "own" | "managed" }) =>
    call<{ account: PayAccount }>("POST", P(projectId, "connect"), body),
  requestSetup: (projectId: string, body: Omit<SetupRequest, "requestedAt"> & { appName: string }) => call<{ account: PayAccount }>("POST", P(projectId, "request-setup"), body),
  route: (projectId: string, body: { commissionPct: number; accounts: Record<string, string> } | { off: true }) => call<{ account: PayAccount }>("POST", P(projectId, "route"), body),
  disconnect: (projectId: string) => call<{ account: null }>("DELETE", P(projectId)),
  requests: () => call<PayAccount[]>("GET", "/payments-requests"),
  order: (projectId: string, body: { amount: number; label: string; partner?: string }) =>
    call<{ orderId: string; keyId: string; amount: number; currency: string; mode: "test" | "live" }>("POST", P(projectId, "order"), body),
  verify: (projectId: string, body: { orderId: string; paymentId: string; signature: string }) =>
    call<{ paymentId: string; method: string; amount: number; mode: "test" | "live" }>("POST", P(projectId, "verify"), body),
  refund: (projectId: string, body: { paymentId: string; amount?: number }) => call<{ refunded: number; status: string }>("POST", P(projectId, "refund"), body),
};

/** What an app needs to take real payments; set on the live runtime when the project is connected */
export interface PaySettings {
  projectId: string;
  keyId: string;
  mode: "test" | "live";
  appName: string;
  color: string;
  logo?: string;
}

/** Real checkout only when the client switched Payments on and Razorpay is connected; otherwise the app keeps its demo payment screen */
export function paySettingsFor(p: Project): PaySettings | undefined {
  if (!p.addons.includes("addon-payments") || p.payments?.status !== "connected" || !p.payments.keyId) return undefined;
  return { projectId: p.id, keyId: p.payments.keyId, mode: p.payments.mode ?? "test", appName: p.name, color: p.theme.primary };
}

type RazorpayCtor = new (opts: Record<string, unknown>) => { open: () => void; on: (ev: string, fn: (r: { error?: { description?: string } }) => void) => void };
let loading: Promise<RazorpayCtor> | null = null;
function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  loading ??= new Promise((done, fail) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => (w.Razorpay ? done(w.Razorpay) : fail(new Error("Razorpay didn't load")));
    s.onerror = () => ((loading = null), fail(new Error("Couldn't load Razorpay. Check the internet connection.")));
    document.head.appendChild(s);
  });
  return loading;
}

export class PayCancelled extends Error {}

/**
 * Take one real payment. Resolves with the payment id and a readable method
 * ("UPI · priya@okaxis"); rejects with PayCancelled when the customer closes the
 * checkout, or an Error with a plain reason when it fails.
 */
export async function payNow(s: PaySettings, amount: number, label: string, opts: { partner?: string; prefill?: { name?: string; contact?: string } } = {}) {
  const [Razorpay, order] = await Promise.all([loadCheckout(), payApi.order(s.projectId, { amount, label, partner: opts.partner })]);
  const result = await new Promise<{ razorpay_payment_id: string; razorpay_signature: string }>((done, fail) => {
    const rzp = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: s.appName,
      description: label,
      image: s.logo,
      prefill: opts.prefill,
      theme: { color: s.color },
      handler: done,
      modal: { ondismiss: () => fail(new PayCancelled("Payment cancelled")), confirm_close: true },
      retry: { enabled: true, max_count: 2 },
    });
    rzp.on("payment.failed", (r) => fail(new Error(r.error?.description ?? "The payment didn't go through.")));
    rzp.open();
  });
  const v = await payApi.verify(s.projectId, { orderId: order.orderId, paymentId: result.razorpay_payment_id, signature: result.razorpay_signature });
  return { paymentId: v.paymentId, method: v.method, mode: v.mode };
}

/** Payment ids are kept in the "Payment" text an order shows ("UPI · x@y · pay_ABC"), so refunds can find them */
export const paymentIdIn = (text?: string) => text?.match(/\bpay_[A-Za-z0-9]{8,}\b/)?.[0];
