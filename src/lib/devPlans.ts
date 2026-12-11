/**
 * "Talk to a developer": one package, one price. A short questionnaire picks the services a
 * client needs; they can switch any service on or off and the total updates. No per-change fees.
 * Prices are in rupees and include GST. Change them here, in one place.
 */

export type ServiceId =
  | "kickoff"
  | "screens-s"
  | "screens-m"
  | "screens-l"
  | "logic"
  | "int-payments"
  | "int-billing"
  | "int-whatsapp"
  | "int-sheets"
  | "design"
  | "data"
  | "store-android"
  | "store-ios"
  | "care"
  | "dedicated";

export interface Service {
  id: ServiceId;
  icon: string;
  name: string;
  detail: string;
  /** rupees */
  price: number;
  billing: "once" | "monthly";
  group: "Build" | "Connect" | "Launch" | "After launch";
  /** always in the package, can't be turned off */
  included?: boolean;
  /** only one of the services sharing this key can be on */
  oneOf?: string;
}

export const SERVICES: Service[] = [
  { id: "kickoff", icon: "🎥", name: "Kick-off video call & written plan", detail: "45-min screen-share with your developer, then a written plan", price: 0, billing: "once", group: "Build", included: true },
  { id: "screens-s", icon: "📱", name: "Custom screens: 1–2", detail: "New screens or big changes the Studio can't make", price: 4999, billing: "once", group: "Build", oneOf: "screens" },
  { id: "screens-m", icon: "📱", name: "Custom screens: 3–5", detail: "New screens or big changes the Studio can't make", price: 11999, billing: "once", group: "Build", oneOf: "screens" },
  { id: "screens-l", icon: "📱", name: "Custom screens: 6 or more", detail: "A larger rebuild, planned screen by screen", price: 19999, billing: "once", group: "Build", oneOf: "screens" },
  { id: "logic", icon: "🧠", name: "Special business rules", detail: "Pricing rules, approvals, slots, commissions, reports", price: 7999, billing: "once", group: "Build" },
  { id: "design", icon: "🎨", name: "Branding & design polish", detail: "Your logo, colours, fonts and a final design pass", price: 3999, billing: "once", group: "Build" },
  { id: "int-payments", icon: "💳", name: "Online payments", detail: "Razorpay checkout set up in your business name", price: 2999, billing: "once", group: "Connect" },
  { id: "int-billing", icon: "🧾", name: "Your billing / POS software", detail: "Orders and stock sync with Tally, Petpooja, Vyapar and similar", price: 6999, billing: "once", group: "Connect" },
  { id: "int-whatsapp", icon: "💬", name: "WhatsApp & SMS updates", detail: "Order, booking and reminder messages to customers", price: 3999, billing: "once", group: "Connect" },
  { id: "int-sheets", icon: "📊", name: "Google Sheets / CRM", detail: "Leads and orders flow into your sheet or CRM", price: 4999, billing: "once", group: "Connect" },
  { id: "data", icon: "📦", name: "We add your products & content", detail: "Up to 200 items, menus, photos and prices", price: 2499, billing: "once", group: "Launch" },
  { id: "store-android", icon: "🤖", name: "Publish on Google Play", detail: "Store listing, screenshots and review handled", price: 2999, billing: "once", group: "Launch" },
  { id: "store-ios", icon: "🍎", name: "Publish on the App Store", detail: "Apple review, listing and TestFlight handled", price: 4999, billing: "once", group: "Launch" },
  { id: "care", icon: "🛟", name: "Care plan: updates & support", detail: "Up to 10 hours a month of changes, fixes and store updates", price: 4999, billing: "monthly", group: "After launch", oneOf: "after" },
  { id: "dedicated", icon: "🧑‍💻", name: "Dedicated developer", detail: "Up to 80 hours a month, weekly call, priority support", price: 39999, billing: "monthly", group: "After launch", oneOf: "after" },
];

/** 3 or more paid one-time services: this much off the one-time total */
export const BUNDLE_MIN = 3;
export const BUNDLE_OFF = 0.1;

// ---- the questionnaire

export interface Choice {
  id: string;
  label: string;
  hint?: string;
}
export interface Question {
  id: string;
  title: string;
  hint?: string;
  multi?: boolean;
  choices: Choice[];
}

export const QUESTIONS: Question[] = [
  {
    id: "stage",
    title: "Where is your app today?",
    choices: [
      { id: "idea", label: "Still shaping it in the Studio", hint: "Not live yet" },
      { id: "ready", label: "Almost ready to launch", hint: "Needs a few things first" },
      { id: "live", label: "Already live with customers", hint: "Wants more features" },
    ],
  },
  {
    id: "build",
    title: "What should a developer build for you?",
    hint: "Pick all that apply, or none",
    multi: true,
    choices: [
      { id: "screens", label: "New screens or big changes" },
      { id: "logic", label: "Special business rules", hint: "Pricing, approvals, commissions…" },
      { id: "design", label: "My branding and a design polish" },
      { id: "data", label: "Add my products, menu or content" },
    ],
  },
  {
    id: "size",
    title: "Roughly how much needs changing?",
    hint: "Your best guess is fine",
    choices: [
      { id: "s", label: "A little", hint: "1–2 screens" },
      { id: "m", label: "A fair amount", hint: "3–5 screens" },
      { id: "l", label: "A lot", hint: "6 or more screens" },
    ],
  },
  {
    id: "connect",
    title: "What should your app connect to?",
    hint: "Pick all that apply, or none",
    multi: true,
    choices: [
      { id: "payments", label: "Online payments" },
      { id: "billing", label: "My billing / POS software" },
      { id: "whatsapp", label: "WhatsApp or SMS messages" },
      { id: "sheets", label: "Google Sheets or a CRM" },
    ],
  },
  {
    id: "stores",
    title: "Where should customers get your app?",
    choices: [
      { id: "web", label: "A web link is enough", hint: "No app stores" },
      { id: "android", label: "Google Play" },
      { id: "ios", label: "Apple App Store" },
      { id: "both", label: "Both app stores" },
    ],
  },
  {
    id: "after",
    title: "After launch, who makes changes?",
    choices: [
      { id: "self", label: "I'll manage it in the Studio", hint: "No monthly cost" },
      { id: "care", label: "A developer when I need one", hint: "Care plan, monthly" },
      { id: "dedicated", label: "My own dedicated developer", hint: "For growing businesses" },
    ],
  },
];

export type Answers = Record<string, string[]>;

/** Questions to ask, given the answers so far ("how much" only matters if screens are wanted) */
export const questionsFor = (a: Answers) => QUESTIONS.filter((q) => q.id !== "size" || (a.build ?? []).includes("screens"));

/** The services the answers point to */
export function recommend(a: Answers): Set<ServiceId> {
  const on = new Set<ServiceId>(["kickoff"]);
  const has = (q: string, c: string) => (a[q] ?? []).includes(c);
  if (has("build", "screens")) on.add(has("size", "l") ? "screens-l" : has("size", "m") ? "screens-m" : "screens-s");
  if (has("build", "logic")) on.add("logic");
  if (has("build", "design")) on.add("design");
  if (has("build", "data")) on.add("data");
  if (has("connect", "payments")) on.add("int-payments");
  if (has("connect", "billing")) on.add("int-billing");
  if (has("connect", "whatsapp")) on.add("int-whatsapp");
  if (has("connect", "sheets")) on.add("int-sheets");
  if (has("stores", "android") || has("stores", "both")) on.add("store-android");
  if (has("stores", "ios") || has("stores", "both")) on.add("store-ios");
  if (has("after", "care")) on.add("care");
  if (has("after", "dedicated")) on.add("dedicated");
  return on;
}

/** Turn a service on or off, keeping "one of" groups to a single choice */
export function toggle(on: Set<ServiceId>, id: ServiceId): Set<ServiceId> {
  const s = SERVICES.find((x) => x.id === id)!;
  if (s.included) return on;
  const next = new Set(on);
  if (next.has(id)) next.delete(id);
  else {
    if (s.oneOf) for (const o of SERVICES) if (o.oneOf === s.oneOf) next.delete(o.id);
    next.add(id);
  }
  return next;
}

export interface Quote {
  /** one-time, before the bundle saving */
  onceList: number;
  saving: number;
  once: number;
  monthly: number;
  paidCount: number;
}

export function quote(on: Set<ServiceId>): Quote {
  const picked = SERVICES.filter((s) => on.has(s.id));
  const onceItems = picked.filter((s) => s.billing === "once" && s.price > 0);
  const onceList = onceItems.reduce((t, s) => t + s.price, 0);
  const saving = onceItems.length >= BUNDLE_MIN ? Math.round((onceList * BUNDLE_OFF) / 100) * 100 : 0;
  const monthly = picked.filter((s) => s.billing === "monthly").reduce((t, s) => t + s.price, 0);
  return { onceList, saving, once: onceList - saving, monthly, paidCount: onceItems.length };
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
