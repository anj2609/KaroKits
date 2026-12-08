import { ADDONS } from "../catalog/addons";
import type { CatalogApp, FontId } from "../catalog/types";
import { withAddons, type NavStyle, type Project } from "./project";
import { COLOR_WORDS, FONTS, VIBES } from "./theme";

/**
 * The Magic bar: plain-English edits instead of drag and drop.
 * "make it dark and purple, add payments, call it ZenFit"
 */
export interface CommandResult {
  project: Project;
  changes: string[];
  understood: boolean;
  /** Parts of the request that matched nothing */
  missed: string[];
}

export const MAGIC_EXAMPLES = [
  "make it dark",
  "use purple",
  "add payments and chat",
  "call it ZenFit",
  "playful vibe",
  "rounded corners",
  "side menu",
  "remove reviews",
  "serif font",
];

const ADD_VERBS = /\b(add|enable|include|turn on|switch on|with|need|want|give me|show)\b/;
const REMOVE_VERBS = /\b(remove|disable|turn off|switch off|without|no|drop|hide|delete|get rid of)\b/;

function titleCase(s: string) {
  return s.replace(/\s+/g, " ").trim().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
}

function wordIn(text: string, word: string) {
  return new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text);
}

export function applyCommand(input: string, start: Project, app: CatalogApp): CommandResult {
  let p: Project = structuredClone(start);
  const changes: string[] = [];
  const missed: string[] = [];
  let lastMode: "add" | "remove" | null = null;

  // Pull out naming phrases first so "call it Pink Paws and make it dark" keeps the name intact
  const clauses = input
    .split(/\s*(?:,|;|\band then\b|\bthen\b|\band\b|\balso\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const original of clauses) {
    const c = original.toLowerCase();

    // ---- name & tagline
    const nameM = original.match(/(?:call it|name it|rename(?: it)?(?: to)?|named|title it|brand it)\s+["“]?([^"”]{1,30})["”]?$/i);
    if (nameM) {
      p.name = titleCase(nameM[1]);
      changes.push(`✏️ Name → ${p.name}`);
      continue;
    }
    const tagM = original.match(/(?:tagline|slogan|subtitle)\s*(?:to|is|=|:)?\s*["“]?([^"”]{2,60})["”]?$/i);
    if (tagM) {
      p.tagline = tagM[1].trim();
      changes.push(`💬 Tagline → “${p.tagline}”`);
      continue;
    }

    // ---- icon
    const emoji = original.match(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/u);
    if (emoji && /\b(icon|logo|emoji)\b/.test(c)) {
      p.icon = emoji[0];
      changes.push(`🖼️ Icon → ${p.icon}`);
      continue;
    }

    let matched = false;

    // ---- vibe
    const vibe = VIBES.find((v) => wordIn(c, v.id) || wordIn(c, v.name));
    if (vibe && !/\bfont\b/.test(c)) {
      p.theme = { ...vibe.theme };
      p.vibe = vibe.id;
      changes.push(`${vibe.emoji} Vibe → ${vibe.name}`);
      matched = true;
    }

    // ---- mode
    if (/\b(dark|night)\b/.test(c) && !vibe) {
      p.theme.mode = "dark";
      changes.push("🌙 Dark mode on");
      matched = true;
    } else if (/\b(light|bright|white)\b/.test(c) && !/\blight ?blue\b/.test(c) && !vibe) {
      p.theme.mode = "light";
      changes.push("☀️ Light mode on");
      matched = true;
    }

    // ---- colours
    const hex = original.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/i)?.[0];
    const colorWord = Object.keys(COLOR_WORDS).find((w) => wordIn(c, w));
    const color = hex ?? (colorWord ? COLOR_WORDS[colorWord] : undefined);
    if (color && !(colorWord === "white" && !hex)) {
      if (/\b(accent|secondary|highlight)\b/.test(c)) {
        p.theme.accent = color;
        changes.push(`✨ Accent → ${colorWord ?? color}`);
      } else {
        p.theme.primary = color;
        changes.push(`🎨 Main colour → ${colorWord ?? color}`);
      }
      matched = true;
    }

    // ---- font
    if (/\b(font|type|typeface|text style)\b/.test(c) || /\b(serif|mono|monospace)\b/.test(c)) {
      const fontMap: [RegExp, FontId][] = [
        [/\bserif|elegant|classy|fancy\b/, "serif"],
        [/\bmono|monospace|code|hacker|terminal\b/, "mono"],
        [/\brounded|round|playful|cute|friendly\b/, "rounded"],
        [/\btech|techy|grotesk|modern\b/, "grotesk"],
        [/\binter|neutral|plain|simple|clean\b/, "inter"],
        [/\bjakarta|default\b/, "jakarta"],
      ];
      const f = fontMap.find(([re]) => re.test(c));
      if (f) {
        p.theme.font = f[1];
        changes.push(`🔤 Font → ${FONTS[f[1]].label}`);
        matched = true;
      }
    } else {
      // ---- corners
      if (/\bpill\b/.test(c)) (p.theme.radius = 28), changes.push("⬭ Corners → Pill"), (matched = true);
      else if (/\b(rounded|round|curvy|smooth)\b/.test(c)) (p.theme.radius = 20), changes.push("◯ Corners → Round"), (matched = true);
      else if (/\b(sharp|square|boxy)\b/.test(c)) (p.theme.radius = 4), changes.push("▢ Corners → Sharp"), (matched = true);
    }

    // ---- navigation
    const navMap: [RegExp, NavStyle, string][] = [
      [/\b(side ?menu|drawer|hamburger|sidebar|side bar)\b/, "drawer", "☰ Navigation → Side menu"],
      [/\b(top ?tabs|top ?bar|top ?menu|top ?nav)\b/, "top", "⬆️ Navigation → Top tabs"],
      [/\b(bottom ?tabs|tab ?bar|bottom ?bar|bottom ?nav)\b/, "tabs", "⬇️ Navigation → Bottom tabs"],
    ];
    const nav = navMap.find(([re]) => re.test(c));
    if (nav) {
      p.nav = nav[1];
      changes.push(nav[2]);
      matched = true;
    }

    // ---- features & power-ups
    const saysRemove = REMOVE_VERBS.test(c);
    const saysAdd = !saysRemove && ADD_VERBS.test(c);
    if (saysRemove || saysAdd) lastMode = saysRemove ? "remove" : "add";
    // "add payments and chat": "chat" inherits the verb from the clause before it
    const removing = saysRemove || (!saysAdd && !matched && lastMode === "remove");
    const adding = saysAdd || (!saysRemove && !matched && lastMode === "add");
    if (removing || adding) {
      for (const f of app.features) {
        const words = [f.id.replace(/-/g, " "), f.name.toLowerCase(), ...f.name.toLowerCase().split(/\s+/).filter((w) => w.length > 3)];
        if (!words.some((w) => wordIn(c, w))) continue;
        matched = true;
        if (removing) {
          if (f.core) {
            changes.push(`🔒 ${f.name} is the heart of this app, so it stays`);
          } else if (!p.disabledFeatures.includes(f.id)) {
            p.disabledFeatures = [...p.disabledFeatures, f.id];
            changes.push(`➖ ${f.icon} ${f.name} off`);
          }
        } else if (p.disabledFeatures.includes(f.id)) {
          p.disabledFeatures = p.disabledFeatures.filter((x) => x !== f.id);
          changes.push(`➕ ${f.icon} ${f.name} on`);
        } else {
          changes.push(`✅ ${f.icon} ${f.name} is already on`);
        }
      }
      for (const a of ADDONS) {
        if (!a.aliases.some((al) => wordIn(c, al))) continue;
        // Don't also toggle an add-on when a template feature already matched the same word
        if (app.features.some((f) => a.aliases.some((al) => f.name.toLowerCase().includes(al)))) continue;
        matched = true;
        const on = p.addons.includes(a.id);
        if (removing && on) {
          p = withAddons(p, p.addons.filter((x) => x !== a.id));
          changes.push(`➖ ${a.icon} ${a.name} removed`);
        } else if (adding && !on) {
          p = withAddons(p, [...p.addons, a.id]);
          changes.push(`➕ ${a.icon} ${a.name} added`);
        }
      }
      // screens by name
      if (removing) {
        for (const s of app.screens) {
          if (s.id === app.screens[0].id) continue;
          if (wordIn(c, s.name.toLowerCase()) && !p.hiddenScreens.includes(s.id) && !changes.some((x) => x.includes(s.name))) {
            p.hiddenScreens = [...p.hiddenScreens, s.id];
            changes.push(`🙈 ${s.name} screen hidden`);
            matched = true;
          }
        }
      }
    }

    if (!matched) missed.push(original);
  }

  return { project: p, changes, understood: changes.length > 0, missed };
}
