import type { CSSProperties } from "react";
import type { AppTheme, FontId } from "../catalog/types";

export const FONTS: Record<FontId, { label: string; stack: string; feel: string }> = {
  jakarta: { label: "Jakarta", stack: "'Plus Jakarta Sans', system-ui, sans-serif", feel: "Friendly" },
  inter: { label: "Inter", stack: "'Inter', system-ui, sans-serif", feel: "Neutral" },
  serif: { label: "Fraunces", stack: "'Fraunces', Georgia, serif", feel: "Elegant" },
  rounded: { label: "Nunito", stack: "'Nunito', system-ui, sans-serif", feel: "Playful" },
  grotesk: { label: "Space Grotesk", stack: "'Space Grotesk', system-ui, sans-serif", feel: "Techy" },
  mono: { label: "JetBrains Mono", stack: "'JetBrains Mono', ui-monospace, monospace", feel: "Hacker" },
};

export const SWATCHES = [
  "#6C5CE7", "#4F46E5", "#2563EB", "#0EA5E9", "#14B8A6", "#10B981",
  "#65A30D", "#F59E0B", "#F97316", "#EF4444", "#E0567A", "#D946EF",
  "#1F3864", "#111827",
];

export const ACCENTS = ["#FFB86B", "#FDE047", "#34D399", "#22D3EE", "#A78BFA", "#F472B6", "#FB7185", "#F59E0B"];

export const RADII = [
  { label: "Sharp", value: 4, icon: "▢" },
  { label: "Soft", value: 12, icon: "▢" },
  { label: "Round", value: 20, icon: "◯" },
  { label: "Pill", value: 28, icon: "⬭" },
];

export interface Vibe {
  id: string;
  name: string;
  emoji: string;
  blurb: string;
  theme: AppTheme;
}

export const VIBES: Vibe[] = [
  { id: "minimal", name: "Clean & Minimal", emoji: "🤍", blurb: "Calm, lots of white space", theme: { primary: "#111827", accent: "#A78BFA", mode: "light", font: "inter", radius: 12 } },
  { id: "fresh", name: "Fresh", emoji: "🌿", blurb: "Healthy, light, natural", theme: { primary: "#10B981", accent: "#FDE047", mode: "light", font: "rounded", radius: 20 } },
  { id: "bold", name: "Bold", emoji: "⚡", blurb: "Loud, confident, punchy", theme: { primary: "#2563EB", accent: "#FDE047", mode: "light", font: "grotesk", radius: 6 } },
  { id: "elegant", name: "Elegant", emoji: "🥂", blurb: "Premium and refined", theme: { primary: "#7C2D5B", accent: "#F5C26B", mode: "light", font: "serif", radius: 14 } },
  { id: "playful", name: "Playful", emoji: "🎈", blurb: "Fun, round, cheerful", theme: { primary: "#F97316", accent: "#F472B6", mode: "light", font: "rounded", radius: 28 } },
  { id: "midnight", name: "Midnight", emoji: "🌙", blurb: "Dark with neon glow", theme: { primary: "#8B5CF6", accent: "#22D3EE", mode: "dark", font: "grotesk", radius: 16 } },
  { id: "pro", name: "Pro", emoji: "💼", blurb: "Trustworthy, business-ready", theme: { primary: "#1F3864", accent: "#2EB67D", mode: "light", font: "inter", radius: 10 } },
  { id: "terminal", name: "Terminal", emoji: "👾", blurb: "Dark, geeky, monospace", theme: { primary: "#22C55E", accent: "#FDE047", mode: "dark", font: "mono", radius: 4 } },
];

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [108, 92, 231];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}

export function mix(a: string, b: string, amount: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex([r1 + (r2 - r1) * amount, g1 + (g2 - g1) * amount, b1 + (b2 - b1) * amount]);
}

export function alpha(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function luminance(hex: string): number {
  const ch = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** White or near-black, whichever reads better on the colour */
export function onColor(hex: string): string {
  const contrastWithWhite = 1.05 / (luminance(hex) + 0.05);
  return contrastWithWhite >= 2.6 ? "#FFFFFF" : "#111111";
}

/** CSS variables used by the device preview */
export function themeVars(theme: AppTheme): CSSProperties {
  const dark = theme.mode === "dark";
  const base = dark ? "#0E1016" : "#FFFFFF";
  const vars: Record<string, string> = {
    "--t-primary": theme.primary,
    "--t-on-primary": onColor(theme.primary),
    // the direction to fade brand surfaces so text on them only gets MORE readable
    "--t-shade": onColor(theme.primary) === "#FFFFFF" ? "#000000" : "#FFFFFF",
    "--t-accent": theme.accent,
    "--t-on-accent": onColor(theme.accent),
    "--t-bg": mix(base, theme.primary, dark ? 0.07 : 0.035),
    "--t-card": dark ? mix("#191C25", theme.primary, 0.06) : "#FFFFFF",
    "--t-soft": alpha(theme.primary, dark ? 0.22 : 0.1),
    "--t-fg": dark ? "#F3F4F6" : "#15161C",
    "--t-muted": dark ? "#9CA3AF" : "#6B7280",
    "--t-line": dark ? "rgba(255,255,255,0.09)" : "rgba(17,24,39,0.08)",
    "--t-radius": `${theme.radius}px`,
    "--t-radius-sm": `${Math.max(2, Math.round(theme.radius * 0.6))}px`,
    "--t-font": FONTS[theme.font]?.stack ?? FONTS.jakarta.stack,
    "--t-primary-text": dark ? mix(theme.primary, "#FFFFFF", 0.35) : mix(theme.primary, "#000000", 0.05),
  };
  return vars as CSSProperties;
}

export function sameTheme(a: AppTheme, b: AppTheme): boolean {
  return (
    a.primary.toLowerCase() === b.primary.toLowerCase() &&
    a.accent.toLowerCase() === b.accent.toLowerCase() &&
    a.mode === b.mode &&
    a.font === b.font &&
    a.radius === b.radius
  );
}

/** Named colours the Magic bar understands */
export const COLOR_WORDS: Record<string, string> = {
  red: "#EF4444", crimson: "#DC2626", maroon: "#7F1D1D", rose: "#F43F5E", pink: "#EC4899",
  magenta: "#D946EF", purple: "#8B5CF6", violet: "#7C3AED", lavender: "#A78BFA", indigo: "#4F46E5",
  blue: "#2563EB", navy: "#1F3864", sky: "#0EA5E9", cyan: "#06B6D4", teal: "#14B8A6",
  turquoise: "#2DD4BF", mint: "#34D399", green: "#10B981", emerald: "#059669", lime: "#65A30D",
  olive: "#6B7A2A", yellow: "#EAB308", gold: "#D4A017", amber: "#F59E0B", orange: "#F97316",
  coral: "#FB7185", peach: "#FDBA74", brown: "#92400E", black: "#111827", grey: "#6B7280",
  gray: "#6B7280", slate: "#475569", saffron: "#F4A300",
};
