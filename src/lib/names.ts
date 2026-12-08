import type { CatalogApp } from "../catalog/types";
import { kitWorld } from "../catalog/categories";
import { stem, tokenize } from "./match";

const SUFFIXES = ["ly", "ify", "hub", "nest", "loop", "go", "mate", "verse", "wala", "box", "spot", "kit", "pal", "bee", "zen"];
const PREFIXES = ["My", "Go", "Hey", "Snap", "Get", "Tap", "Daily", "Swift", "Happy", "Bright"];
const ROOTS_BY_CATEGORY: Record<string, string[]> = {
  "Websites & creators": ["Page", "Studio", "Link", "Folio", "Craft", "Spark"],
  Commerce: ["Cart", "Dukaan", "Bazaar", "Deal", "Haul", "Mart"],
  "Bookings & services": ["Slot", "Book", "Visit", "Ease", "Seva", "Fix"],
  "Mobility & delivery": ["Zip", "Ride", "Dash", "Swift", "Go", "Zoom"],
  "Food & hospitality": ["Tiffin", "Spice", "Bite", "Chai", "Thali", "Yum"],
  Education: ["Learn", "Gyan", "Quiz", "Study", "Brain", "Vidya"],
  "Community & social": ["Circle", "Tribe", "Kin", "Huddle", "Adda", "Sangam"],
  "Media & events": ["Buzz", "Reel", "Tune", "Fest", "Hype", "Stage"],
  "Health & fitness": ["Fit", "Pulse", "Flex", "Move", "Strong", "Zen"],
  Productivity: ["Task", "Flow", "Focus", "Done", "Plan", "Sprint"],
  "Business operations": ["Ledger", "Hisaab", "Biz", "Khata", "Desk", "Track"],
  "Jobs & hiring": ["Hire", "Talent", "Kaam", "Gig", "Naukri", "Crew"],
  "Property & travel": ["Nest", "Ghar", "Stay", "Yatra", "Roam", "Key"],
  AI: ["Smart", "Genie", "Mind", "Bolt", "Sense", "Nova"],
};

const IDEA_STOPWORDS = new Set(["want", "with", "that", "this", "app", "apps", "build", "make", "people", "where", "their", "users", "called", "named", "call", "name", "like", "from", "have", "need", "for", "your", "payment", "payments"]);

function cap(w: string) {
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function pick<T>(arr: T[], rnd: () => number): T {
  return arr[Math.floor(rnd() * arr.length)];
}

/** Playful name ideas from the idea text and the template's world */
export function suggestNames(app: CatalogApp, idea = "", seed = Date.now()): string[] {
  let s = seed % 2147483647 || 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

  // drop "called DabbaGo": the client already named it, and "called" is not a name root
  const ideaText = idea.replace(/\b(called|named|call it|name it)\s+\S+/gi, " ");
  const ideaRoots = tokenize(ideaText)
    .filter((w) => w.length >= 4 && w.length <= 8 && !IDEA_STOPWORDS.has(w))
    .map((w) => cap(stem(w)));
  const roots = [...new Set([...ideaRoots, ...(ROOTS_BY_CATEGORY[kitWorld(app)] ?? ["Spark", "Nova", "Bloom"])])];

  const out = new Set<string>();
  let guard = 0;
  while (out.size < 6 && guard++ < 60) {
    const root = pick(roots, rnd);
    const style = rnd();
    let name: string;
    if (style < 0.45) name = root + pick(SUFFIXES, rnd);
    else if (style < 0.7) name = pick(PREFIXES, rnd) + root;
    else {
      const other = roots.filter((r) => r.toLowerCase() !== root.toLowerCase());
      name = root + cap(other.length ? pick(other, rnd) : pick(SUFFIXES, rnd));
    }
    // never "VisitVisit" or "GlowGlow"
    const half = name.length / 2;
    const doubled = Number.isInteger(half) && name.slice(0, half).toLowerCase() === name.slice(half).toLowerCase();
    if (!doubled && name.length <= 14 && name.toLowerCase() !== app.name.toLowerCase()) out.add(name);
  }
  return [...out];
}

export const ICON_CHOICES = [
  "✨", "🚀", "💜", "🔥", "🌿", "🌸", "⚡", "🎯", "🧠", "💎", "🌈", "🍀",
  "☕", "🍕", "🥗", "🛍️", "💇", "💅", "🏋️", "🧘", "🩺", "💊", "🐾", "🐶",
  "🏡", "✈️", "🎟️", "🎓", "📚", "💰", "📈", "💼", "🗂️", "✅", "📊", "🛡️",
  "🎵", "📸", "🎮", "🌍", "🧩", "🦄",
];
