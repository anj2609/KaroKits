import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DATA_DIR } from "./util.ts";

/** "Talk to a developer" requests from clients, for the team page (#/team/developers) */
export interface DevRequest {
  id: string;
  /** package: built from the questionnaire; chat: a free question. (call/build/dedicated: older requests) */
  plan: "package" | "chat" | "call" | "build" | "dedicated";
  /** service ids from src/lib/devPlans.ts */
  services?: string[];
  /** rupees, as shown to the client */
  once?: number;
  monthly?: number;
  saving?: number;
  /** the questionnaire, as "question answer" lines */
  answers?: string[];
  name: string;
  phone: string;
  email: string;
  /** what they want built */
  need: string;
  /** how they'd like to be contacted */
  prefer: "whatsapp" | "call" | "email" | "video";
  appName?: string;
  projectId?: string;
  at: number;
  status: "new" | "contacted" | "done";
}

export class DevError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const FILE = resolve(DATA_DIR, "dev-requests.json");
const list: DevRequest[] = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as DevRequest[]) : [];
function save() {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(list, null, 2));
}

const PLANS = ["package", "chat"] as const;
const PREFS = ["whatsapp", "call", "email", "video"] as const;

const money = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 10_000_000 ? Math.round(v) : undefined);

export function addRequest(body: Record<string, unknown>): DevRequest {
  const str = (k: string, n: number) => String(body[k] ?? "").trim().slice(0, n);
  const plan = PLANS.find((p) => p === body.plan);
  if (!plan) throw new DevError(400, "Pick how you'd like to work with a developer.");
  const r: DevRequest = {
    id: `dr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    plan,
    name: str("name", 120),
    phone: String(body.phone ?? "").replace(/[^\d+]/g, "").slice(0, 15),
    email: str("email", 120),
    need: str("need", 1500),
    services: Array.isArray(body.services) ? body.services.filter((x): x is string => typeof x === "string" && /^[a-z-]{2,30}$/.test(x)).slice(0, 30) : undefined,
    once: money(body.once),
    monthly: money(body.monthly),
    saving: money(body.saving),
    answers: Array.isArray(body.answers) ? body.answers.map((x) => String(x).slice(0, 300)).slice(0, 12) : undefined,
    prefer: PREFS.find((p) => p === body.prefer) ?? "whatsapp",
    appName: str("appName", 120) || undefined,
    projectId: /^[A-Za-z0-9_-]{2,64}$/.test(String(body.projectId ?? "")) ? String(body.projectId) : undefined,
    at: Date.now(),
    status: "new",
  };
  if (!r.name) throw new DevError(400, "Add your name.");
  if (!/^\+?\d{10,13}$/.test(r.phone)) throw new DevError(400, "Add a mobile number we can reach you on (10 digits).");
  if (r.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) throw new DevError(400, "That email address doesn't look right.");
  if (r.plan === "chat" && r.need.length < 10) throw new DevError(400, "Tell us a little about what you'd like to ask.");
  list.push(r);
  save();
  return r;
}

export const allRequests = () => [...list].sort((a, b) => (a.status === "new") === (b.status === "new") ? b.at - a.at : a.status === "new" ? -1 : 1);

export function setStatus(id: string, status: unknown) {
  const r = list.find((x) => x.id === id);
  if (!r) throw new DevError(404, "Request not found.");
  if (status !== "new" && status !== "contacted" && status !== "done") throw new DevError(400, "Unknown status.");
  r.status = status;
  save();
  return r;
}
