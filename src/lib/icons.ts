import type { AppTheme, CatalogApp } from "../catalog/types";

/**
 * Designed app icons: a glyph (emoji or the app's initials) on a gradient tile with a shape and
 * an optional pattern. "Regenerate" makes fresh variants; nothing to draw by hand.
 */
export interface IconStyle {
  mode: "emoji" | "monogram";
  glyph: string;
  c1: string;
  c2: string;
  shape: "squircle" | "circle" | "leaf" | "square";
  pattern: "none" | "dots" | "rings" | "stripes" | "grid";
  angle: number;
}

const EMOJI_BY_CATEGORY: Record<string, string[]> = {
  "Food & hospitality": ["🍛", "🍱", "🥘", "🍕", "☕", "🥗", "🍜", "🧁", "🍽️", "🌶️"],
  Commerce: ["🛍️", "🛒", "🏷️", "👗", "💎", "🧺", "📦", "🎁", "👟", "🪔"],
  "Bookings & services": ["✨", "💇", "💅", "📅", "🧖", "🛠️", "🧹", "🔧", "💆", "🪞"],
  "Health & fitness": ["💪", "🏋️", "🧘", "🥗", "❤️", "🏃", "🍎", "⚡", "🔥", "🩺"],
  Education: ["🎓", "📚", "✏️", "🧠", "🔬", "📝", "💡", "🧮", "🗣️", "🏫"],
  "Media & events": ["🎟️", "🎬", "🎵", "🎤", "📺", "🎧", "🎉", "📸", "🎭", "📻"],
  "Community & social": ["🫶", "💬", "👥", "🌸", "🤝", "📣", "🏘️", "🌟", "🎈", "🪷"],
  Productivity: ["✅", "📋", "⏱️", "🗂️", "📌", "🚀", "🧩", "📈", "🗓️", "⚙️"],
  "Business operations": ["📊", "🧾", "💼", "🏪", "📒", "💰", "🧮", "🏭", "🔐", "📦"],
  "Jobs & hiring": ["💼", "🧑‍💻", "🤝", "📄", "🎯", "🔍", "🏢", "⭐", "🛠️", "📈"],
  "Property & travel": ["🏡", "✈️", "🏨", "🗺️", "🏝️", "🧳", "🏔️", "🔑", "🚪", "🌇"],
  "Mobility & delivery": ["🛵", "🚕", "📦", "⚡", "🚚", "📍", "🏍️", "🚗", "🛺", "🔋"],
  "Websites & creators": ["🌐", "✍️", "🎨", "📷", "🔗", "🪄", "📰", "🎙️", "💌", "🖼️"],
  AI: ["🤖", "✨", "🧠", "🪄", "💬", "🔮", "⚡", "🎙️", "📸", "🛰️"],
};

const PALETTES: [string, string][] = [
  ["#7C3AED", "#EC4899"],
  ["#2563EB", "#06B6D4"],
  ["#F97316", "#FACC15"],
  ["#059669", "#84CC16"],
  ["#E11D48", "#FB923C"],
  ["#0F172A", "#6366F1"],
  ["#DB2777", "#F472B6"],
  ["#0EA5E9", "#22D3EE"],
  ["#B45309", "#F59E0B"],
  ["#4F46E5", "#A855F7"],
  ["#14B8A6", "#3B82F6"],
  ["#111827", "#F59E0B"],
];
const SHAPES: IconStyle["shape"][] = ["squircle", "circle", "leaf", "square"];
const PATTERNS: IconStyle["pattern"][] = ["none", "dots", "rings", "stripes", "grid", "none"];

function rng(seed: number) {
  let s = seed % 2147483647 || 7;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export function initials(name: string) {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  // "DabbaGo" → "DG", "Glam Studio" → "GS", "Fitkit" → "F"
  const caps = name.match(/[A-Z]/g) ?? [];
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (caps.length >= 2) return (caps[0] + caps[1]).toUpperCase();
  return (words[0]?.[0] ?? "A").toUpperCase();
}

/** Fresh icon ideas for an app. Same seed → same ideas. */
export function generateIcons(app: CatalogApp, name: string, theme: AppTheme, seed = Date.now(), count = 6): IconStyle[] {
  const r = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const pool = EMOJI_BY_CATEGORY[app.category] ?? ["✨", "🚀", "💜", "⭐"];
  const out: IconStyle[] = [];
  for (let i = 0; i < count; i++) {
    // the first idea always uses the app's own colours
    const [c1, c2] = i === 0 ? [theme.primary, theme.accent] : pick(PALETTES);
    const monogram = i % 3 === 2;
    out.push({
      mode: monogram ? "monogram" : "emoji",
      glyph: monogram ? initials(name) : pool[(Math.floor(r() * pool.length) + i) % pool.length],
      c1,
      c2,
      shape: pick(SHAPES),
      pattern: pick(PATTERNS),
      angle: [135, 160, 200, 45][Math.floor(r() * 4)],
    });
  }
  return out;
}

/** Default style for an app that hasn't picked one: its emoji on its own colours */
export function defaultIcon(glyph: string, theme: AppTheme): IconStyle {
  return { mode: "emoji", glyph, c1: theme.primary, c2: theme.accent, shape: "squircle", pattern: "none", angle: 135 };
}

const PATTERN_SVG: Record<IconStyle["pattern"], string> = {
  none: "",
  dots: "<circle cx='6' cy='6' r='1.6' fill='white' fill-opacity='.22'/>",
  rings: "<circle cx='12' cy='12' r='9' fill='none' stroke='white' stroke-opacity='.16' stroke-width='1.5'/>",
  stripes: "<path d='M-3 15 L15 -3 M9 21 L21 9' stroke='white' stroke-opacity='.16' stroke-width='3'/>",
  grid: "<path d='M0 .5 H12 M.5 0 V12' stroke='white' stroke-opacity='.15'/>",
};
const PATTERN_SIZE: Record<IconStyle["pattern"], number> = { none: 0, dots: 12, rings: 24, stripes: 12, grid: 12 };

export function patternUrl(p: IconStyle["pattern"]) {
  if (p === "none") return "";
  const s = PATTERN_SIZE[p];
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}'>${PATTERN_SVG[p]}</svg>`)}")`;
}

export const RADIUS: Record<IconStyle["shape"], string> = {
  squircle: "28%",
  circle: "50%",
  leaf: "50% 10% 50% 10%",
  square: "14%",
};
