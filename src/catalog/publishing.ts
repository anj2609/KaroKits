import type { Project } from "../lib/project";
import { getAddon } from "./addons";
import { kitWorld } from "./categories";
import { screenRole } from "./index";
import type { CatalogApp, Feature, Tier } from "./types";

/**
 * App store publishing: which stores a kit can go to, what it costs, and the
 * auto-generated store listing. All prices are in ₹ and live in this one file.
 */

export type StoreId = "play" | "appstore";

export interface StoreInfo {
  id: StoreId;
  name: string;
  console: string;
  icon: string;
  /** Our publishing service, one-time, when the plan doesn't include it */
  serviceFee: number;
  /** Our store upkeep (updates, policy changes, re-submissions), monthly, when not included */
  upkeepMonthly: number;
  /** Charged by the store itself, passed through at cost (approx. INR of a USD fee) */
  storeFee: { amount: number; per: "one-time" | "year"; note: string };
  /** Plans that already include this store */
  includedIn: Tier[];
  /** Typical review time, shown to clients */
  review: string;
  limits: { title: number; short?: number; full: number };
}

export const STORES: Record<StoreId, StoreInfo> = {
  play: {
    id: "play",
    name: "Google Play Store",
    console: "Google Play Console",
    icon: "🤖",
    serviceFee: 7500,
    upkeepMonthly: 1000,
    storeFee: { amount: 2100, per: "one-time", note: "Google Play developer registration ($25, paid once to Google)" },
    includedIn: ["Pro", "Mobile Lite", "Mobile Pro"],
    review: "a few hours to 3 days",
    limits: { title: 30, short: 80, full: 4000 },
  },
  appstore: {
    id: "appstore",
    name: "Apple App Store",
    console: "App Store Connect",
    icon: "🍎",
    serviceFee: 15000,
    upkeepMonthly: 1000,
    storeFee: { amount: 8300, per: "year", note: "Apple Developer Program ($99 a year, paid to Apple)" },
    includedIn: ["Mobile Lite", "Mobile Pro"],
    review: "24–48 hours",
    limits: { title: 30, full: 4000 },
  },
};

/** Can this kit go to this store, and how */
export function storeSupport(app: CatalogApp, store: StoreId): { ok: boolean; how: string } {
  const ch = app.channels ?? [];
  if (store === "play") {
    if (ch.includes("Android")) return { ok: true, how: "Native Android app" };
    if (ch.includes("Web")) return { ok: true, how: "Installable Android app built from the web app" };
    return { ok: false, how: `Runs on ${ch.join(", ") || "the web"}, not as a phone app` };
  }
  if (ch.includes("iOS")) return { ok: true, how: "Native iPhone app" };
  return { ok: false, how: "Apple doesn't accept thin web wrappers; available on Mobile Lite / Mobile Pro kits" };
}

export const isIncluded = (app: CatalogApp, store: StoreId) => !!app.pricing && STORES[store].includedIn.includes(app.pricing.tier);

export interface QuoteLine {
  label: string;
  oneTime: number;
  monthly: number;
  yearly: number;
  note?: string;
  /** Paid to Google/Apple, not to us */
  passThrough?: boolean;
  included?: boolean;
}

export interface Quote {
  lines: QuoteLine[];
  oneTime: number;
  monthly: number;
  yearly: number;
  /** One-time + 12 months + yearly fees */
  firstYear: number;
}

/** Full price for a client's app: the kit plan plus each chosen store */
export function quote(app: CatalogApp, stores: StoreId[], account: "managed" | "own"): Quote {
  const lines: QuoteLine[] = [];
  if (app.pricing) {
    lines.push({ label: `${app.name} · ${app.pricing.tier} plan`, oneTime: app.pricing.oneTime, monthly: app.pricing.monthly, yearly: 0 });
  }
  for (const id of stores) {
    const s = STORES[id];
    const inc = isIncluded(app, id);
    lines.push({
      label: `Publishing on ${s.name}`,
      oneTime: inc ? 0 : s.serviceFee,
      monthly: inc ? 0 : s.upkeepMonthly,
      yearly: 0,
      included: inc,
      note: inc ? `Included in your ${app.pricing?.tier} plan` : "Listing, signing, upload, review handling and updates",
    });
    if (account === "managed") {
      lines.push({
        label: s.storeFee.note,
        oneTime: s.storeFee.per === "one-time" ? s.storeFee.amount : 0,
        monthly: 0,
        yearly: s.storeFee.per === "year" ? s.storeFee.amount : 0,
        passThrough: true,
        note: "Charged at cost; skipped if you already have an account",
      });
    }
  }
  const oneTime = lines.reduce((a, l) => a + l.oneTime, 0);
  const monthly = lines.reduce((a, l) => a + l.monthly, 0);
  const yearly = lines.reduce((a, l) => a + l.yearly, 0);
  return { lines, oneTime, monthly, yearly, firstYear: oneTime + monthly * 12 + yearly };
}

/** Store category for a kit category */
export const STORE_CATEGORY: Record<string, { play: string; appstore: string }> = {
  "Websites & creators": { play: "Business", appstore: "Business" },
  Commerce: { play: "Shopping", appstore: "Shopping" },
  "Bookings & services": { play: "Lifestyle", appstore: "Lifestyle" },
  "Mobility & delivery": { play: "Maps & Navigation", appstore: "Navigation" },
  "Food & hospitality": { play: "Food & Drink", appstore: "Food & Drink" },
  Education: { play: "Education", appstore: "Education" },
  "Community & social": { play: "Social", appstore: "Social Networking" },
  "Media & events": { play: "Entertainment", appstore: "Entertainment" },
  "Health & fitness": { play: "Health & Fitness", appstore: "Health & Fitness" },
  Productivity: { play: "Productivity", appstore: "Productivity" },
  "Business operations": { play: "Business", appstore: "Business" },
  "Jobs & hiring": { play: "Business", appstore: "Business" },
  "Property & travel": { play: "Travel & Local", appstore: "Travel" },
  AI: { play: "Productivity", appstore: "Productivity" },
};

export interface Listing {
  title: string;
  shortDescription: string;
  fullDescription: string;
  /** Google Play category */
  playCategory: string;
  /** Apple App Store primary category */
  appStoreCategory: string;
  privacyUrl: string;
  supportEmail: string;
}

/** Store categories for a kit, from the world it really lives in (see kitWorld) */
export function storeCategories(app: CatalogApp): { play: string; appstore: string } {
  return STORE_CATEGORY[kitWorld(app)] ?? STORE_CATEGORY[app.category] ?? { play: "Business", appstore: "Business" };
}

/** Features the store listing should talk about: the customer side only, plus power-ups.
 *  Restaurant, rider and admin tools ("Commission & payouts") belong in the partner apps, not the store page. */
export function customerFeatures(app: CatalogApp, project: Pick<Project, "disabledFeatures" | "addons">): string[] {
  const main = app.roles?.[0]?.id;
  const usedOn = new Map<string, Set<string | undefined>>();
  for (const s of app.screens) {
    for (const b of s.blocks) {
      if (!b.feature) continue;
      if (!usedOn.has(b.feature)) usedOn.set(b.feature, new Set());
      usedOn.get(b.feature)!.add(screenRole(app, s));
    }
  }
  const forCustomers = (f: Feature) => {
    if (!main) return true;
    if (f.screen) {
      const sc = app.screens.find((s) => s.id === f.screen);
      if (sc && screenRole(app, sc) !== main) return false;
    }
    const roles = usedOn.get(f.id);
    return !roles || roles.has(main);
  };
  const kit = app.features.filter((f) => !project.disabledFeatures.includes(f.id) && forCustomers(f)).map((f) => f.name);
  const extras = project.addons.map((id) => getAddon(id)?.name).filter((n): n is string => !!n);
  return [...new Set([...kit, ...extras])];
}

/** A ready-to-submit store listing written from the kit and the client's choices */
export function draftListing(app: CatalogApp, name: string, tagline: string, features: string[]): Listing {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "") || "myapp";
  const cats = storeCategories(app);
  // a tagline written in the owner's voice ("for my town") doesn't belong on a store page read by customers
  const own = tagline.trim();
  const usable = own && !/\b(my|me|i|mine)\b/i.test(own) ? own : "";
  const intro = usable && usable !== app.tagline ? `${name}: ${usable}\n\n${app.tagline}.` : `${name}: ${app.tagline}.`;
  const full = [intro, "", "What you can do:", ...features.map((f) => `• ${f}`), "", `Questions? Write to support@${slug}.app`].join("\n");
  return {
    title: name.slice(0, 30),
    shortDescription: (usable || app.tagline).slice(0, 80),
    fullDescription: full.slice(0, 4000),
    playCategory: cats.play,
    appStoreCategory: cats.appstore,
    privacyUrl: `https://${slug}.karokits.app/privacy`,
    supportEmail: `support@${slug}.app`,
  };
}

/** Content rating questions. Both stores rate apps from a questionnaire; these answers fill it in. */
export interface RatingAnswers {
  /** People can message each other or post things others see */
  interact: boolean;
  /** Sells or shows alcohol or tobacco */
  alcohol: boolean;
  /** Real-money games, betting or lotteries */
  gambling: boolean;
  /** Violence, horror or sexual content */
  mature: boolean;
}

export const RATING_QUESTIONS: { id: keyof RatingAnswers; q: string }[] = [
  { id: "interact", q: "Can people message each other or post things others can see?" },
  { id: "alcohol", q: "Does it sell or show alcohol or tobacco?" },
  { id: "gambling", q: "Does it have real-money games, betting or lotteries?" },
  { id: "mature", q: "Does it show violence, horror or sexual content?" },
];

/** Starting answers worked out from the kit */
export function defaultRatingAnswers(app: CatalogApp): RatingAnswers {
  // feeds, stories, reels and live streams let users see each other's posts. The In-app chat
  // power-up is customer ↔ business support, so it doesn't count; chat in a community kit does.
  const social = new Set(["feed", "stories", "reels", "live", ...(kitWorld(app) === "Community & social" ? ["chat"] : [])]);
  const interact = app.screens.some((s) => screenRole(app, s) === app.roles?.[0]?.id && s.blocks.some((b) => social.has(b.type)));
  const text = `${app.name} ${app.tags.join(" ")}`.toLowerCase();
  return { interact, alcohol: /\b(liquor|alcohol|wine|beer|bar|tobacco)\b/.test(text), gambling: /\b(betting|bet|casino|lottery|fantasy)\b/.test(text), mature: false };
}

/** Expected rating on each store. The stores issue the final rating from their own questionnaires. */
export function estimateRating(a: RatingAnswers): { play: string; appstore: string } {
  if (a.gambling || a.mature) return { play: "Mature 17+", appstore: "17+" };
  if (a.alcohol) return { play: "Teen", appstore: "17+" };
  if (a.interact) return { play: "Everyone · Users interact", appstore: "12+" };
  return { play: "Everyone", appstore: "4+" };
}
