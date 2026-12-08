import source from "../../catalog-source/karo-kits.json";
import type { CatalogApp, Tier } from "./types";

/** Plans from the Karo Kits sheet ("Tiers" tab) */
export interface TierInfo {
  tier: Tier;
  oneTime: number;
  monthly: number;
  trial: string;
  kits: number;
  includes: string;
  emoji: string;
  color: string;
}

const LOOK: Record<Tier, { emoji: string; color: string }> = {
  Starter: { emoji: "🌱", color: "#10A37F" },
  Growth: { emoji: "🚀", color: "#2563EB" },
  Pro: { emoji: "🏢", color: "#7C3AED" },
  AI: { emoji: "🤖", color: "#DB2777" },
  "Mobile Lite": { emoji: "📱", color: "#EA580C" },
  "Mobile Pro": { emoji: "🛰️", color: "#0F172A" },
};

export const TIERS: TierInfo[] = (source.tiers as Omit<TierInfo, "emoji" | "color">[]).map((t) => ({
  ...t,
  tier: t.tier as Tier,
  ...(LOOK[t.tier as Tier] ?? { emoji: "🧩", color: "#6D4AFF" }),
}));

export function tierInfo(tier?: Tier): TierInfo | undefined {
  return TIERS.find((t) => t.tier === tier);
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
/** ₹1,50,000 */
export function rupees(n: number): string {
  return inr.format(n);
}
/** ₹1.5L / ₹75k */
export function rupeesShort(n: number): string {
  if (n >= 100000) return `₹${+(n / 100000).toFixed(2)}L`;
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)}k`;
  return `₹${n}`;
}

export function complexityOf(app: CatalogApp): "starter" | "standard" | "advanced" {
  if (app.complexity) return app.complexity;
  switch (app.pricing?.tier) {
    case "Starter":
      return "starter";
    case "Pro":
    case "Mobile Pro":
      return "advanced";
    default:
      return "standard";
  }
}

export const CHANNEL_ICONS: Record<string, string> = {
  Android: "🤖",
  iOS: "🍎",
  Web: "🌐",
  "Web admin": "🛠️",
  WhatsApp: "💬",
  Phone: "📞",
};
