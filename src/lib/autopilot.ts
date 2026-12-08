import { ADDONS } from "../catalog/addons";
import { storeSupport } from "../catalog/publishing";
import type { CatalogApp } from "../catalog/types";
import { analyzeIdea } from "./match";
import { suggestNames } from "./names";
import { withAddons, type Project } from "./project";
import { VIBES } from "./theme";

/**
 * "Do it for me": sensible choices for each Studio step, for people who'd rather not decide.
 * Returns the updated project and a short sentence saying what was done.
 */

const VIBE_FOR: Record<string, string> = {
  "Food & hospitality": "playful",
  Commerce: "bold",
  "Bookings & services": "elegant",
  "Health & fitness": "fresh",
  Education: "fresh",
  "Media & events": "midnight",
  "Community & social": "playful",
  Productivity: "minimal",
  "Business operations": "pro",
  "Jobs & hiring": "pro",
  "Property & travel": "elegant",
  "Mobility & delivery": "bold",
  "Websites & creators": "minimal",
  AI: "midnight",
};

const ICON_FOR: Record<string, string> = {
  "Food & hospitality": "🍛",
  Commerce: "🛍️",
  "Bookings & services": "✨",
  "Health & fitness": "💪",
  Education: "🎓",
  "Media & events": "🎟️",
  "Community & social": "🫶",
  Productivity: "✅",
  "Business operations": "📊",
  "Jobs & hiring": "💼",
  "Property & travel": "🏡",
  "Mobility & delivery": "🛵",
  "Websites & creators": "🌐",
  AI: "🤖",
};

export function autopilot(step: string, app: CatalogApp, p: Project): { project: Project; did: string } {
  switch (step) {
    case "identity": {
      const name = p.name && p.name !== app.name ? p.name : suggestNames(app, p.idea ?? "", Date.now())[0] ?? app.name;
      const icon = ICON_FOR[app.category] ?? p.icon;
      const tagline = p.idea && p.tagline === app.tagline ? p.idea.replace(/\s+/g, " ").slice(0, 70) : p.tagline;
      return { project: { ...p, name, icon, tagline }, did: `Named it “${name}” with a ${icon} icon` };
    }
    case "style": {
      const v = VIBES.find((x) => x.id === (VIBE_FOR[app.category] ?? "fresh")) ?? VIBES[0];
      return { project: { ...p, theme: { ...v.theme }, vibe: v.id }, did: `Picked the ${v.emoji} ${v.name} look` };
    }
    case "features": {
      // power-ups the idea asks for, plus the two most useful for any app
      const wanted = p.idea ? analyzeIdea(p.idea, [app]).suggestedAddons : [];
      const base = ["addon-notifications", ...(app.category === "Commerce" || app.category === "Food & hospitality" ? ["addon-payments"] : ["addon-reviews"])];
      const add = [...new Set([...p.addons, ...wanted, ...base])].filter((id) => ADDONS.some((a) => a.id === id));
      const fresh = add.filter((x) => !p.addons.includes(x));
      const names = fresh.map((id) => ADDONS.find((a) => a.id === id)?.name).filter(Boolean);
      return { project: { ...withAddons(p, add), disabledFeatures: [] }, did: names.length ? `Turned on every feature and added ${names.join(", ")}` : "Turned on every feature" };
    }
    case "screens":
      return { project: { ...p, hiddenScreens: [], nav: app.platform === "web" ? "tabs" : "tabs" }, did: "Showing every screen with bottom tabs, the easiest for customers" };
    case "words": {
      // greet customers with the app's own name on the first screen
      const home = app.screens[0];
      const i = home.blocks.findIndex((b) => b.type === "header" || b.type === "hero");
      const texts = { ...p.texts };
      if (i >= 0) texts[`${home.id}:${i}:title`] = home.blocks[i].type === "hero" ? `Welcome to ${p.name}` : `Hi from ${p.name} 👋`;
      return { project: { ...p, texts }, did: `Greeted customers with “${p.name}” on the first screen` };
    }
    case "publish": {
      const stores = (["play", "appstore"] as const).filter((s) => storeSupport(app, s).ok);
      return { project: { ...p, publish: { ...(p.publish ?? { account: "managed" }), stores: [...stores], account: p.publish?.account ?? "managed" } }, did: stores.length ? `Chose ${stores.map((s) => (s === "play" ? "Google Play" : "the App Store")).join(" and ")}; we'll set up the account for you` : "This kit runs on the web, so no app store is needed" };
    }
    default:
      return { project: p, did: "" };
  }
}
