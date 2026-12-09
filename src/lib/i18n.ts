import type { CatalogApp } from "../catalog/types";
import { resolveScreens, type Project } from "./project";
import { textLeaves } from "./prompt";
import UI_STRINGS from "./uiStrings.json";

/**
 * Making a client's app multilingual. The kit's own words are English ("en"); every other language
 * is a translation of them, kept per project. The preview shows any language by swapping the words
 * it draws (the app's logic keeps working on the English underneath), and the store app gets each
 * language's screens in the blueprint.
 */

export interface Lang {
  code: string;
  name: string;
  /** the language's own name */
  native: string;
  rtl?: boolean;
}

/** Indian languages first (most Karo Kits clients), then widely used ones. Any other can be added by name. */
export const LANGS: Lang[] = [
  { code: "en", name: "English", native: "English" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "or", name: "Odia", native: "ଓଡ଼ିଆ" },
  { code: "as", name: "Assamese", native: "অসমীয়া" },
  { code: "ur", name: "Urdu", native: "اردو", rtl: true },
  { code: "ne", name: "Nepali", native: "नेपाली" },
  { code: "sa", name: "Sanskrit", native: "संस्कृतम्" },
  { code: "kok", name: "Konkani", native: "कोंकणी" },
  { code: "mai", name: "Maithili", native: "मैथिली" },
  { code: "ar", name: "Arabic", native: "العربية", rtl: true },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "nl", name: "Dutch", native: "Nederlands" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "pl", name: "Polish", native: "Polski" },
  { code: "tr", name: "Turkish", native: "Türkçe" },
  { code: "fa", name: "Persian", native: "فارسی", rtl: true },
  { code: "he", name: "Hebrew", native: "עברית", rtl: true },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "ms", name: "Malay", native: "Bahasa Melayu" },
  { code: "th", name: "Thai", native: "ไทย" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "fil", name: "Filipino", native: "Filipino" },
  { code: "zh", name: "Chinese (Simplified)", native: "简体中文" },
  { code: "zh-Hant", name: "Chinese (Traditional)", native: "繁體中文" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "si", name: "Sinhala", native: "සිංහල" },
  { code: "my", name: "Burmese", native: "မြန်မာ" },
  { code: "km", name: "Khmer", native: "ខ្មែរ" },
  { code: "am", name: "Amharic", native: "አማርኛ" },
  { code: "el", name: "Greek", native: "Ελληνικά" },
  { code: "sv", name: "Swedish", native: "Svenska" },
  { code: "ro", name: "Romanian", native: "Română" },
];

const RTL_CODES = new Set(["ar", "ur", "fa", "he", "ps", "sd", "ug", "yi", "dv", "ks"]);

/** A language by code; codes not in the list (added by name) still get a readable name */
export function langInfo(code: string): Lang {
  const known = LANGS.find((l) => l.code === code);
  if (known) return known;
  let name = code;
  try {
    name = new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    /* custom code */
  }
  let native = name;
  try {
    native = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? name;
  } catch {
    /* custom code */
  }
  return { code, name, native, rtl: RTL_CODES.has(code.split("-")[0]) };
}

/** "Bhojpuri" or "bho" typed by the client → a language code (BCP 47 when Intl knows it) */
export function codeForName(input: string): string | undefined {
  const t = input.trim();
  if (!t) return undefined;
  const lc = t.toLowerCase();
  const hit = LANGS.find((l) => l.name.toLowerCase() === lc || l.native.toLowerCase() === lc || l.code.toLowerCase() === lc);
  if (hit) return hit.code;
  // a code Intl recognises ("bho", "sd", "ckb")
  if (/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(t)) {
    try {
      const n = new Intl.DisplayNames(["en"], { type: "language" }).of(t);
      if (n && n.toLowerCase() !== lc) return t;
    } catch {
      /* not a code */
    }
  }
  // any other name: search Intl's names for 2-3 letter codes
  const dn = new Intl.DisplayNames(["en"], { type: "language" });
  const letters = "abcdefghijklmnopqrstuvwxyz";
  for (const a of letters)
    for (const b of letters) {
      for (const code of [a + b, ...[...letters].map((c) => a + b + c)]) {
        try {
          if (dn.of(code)?.toLowerCase() === lc) return code;
        } catch {
          /* skip */
        }
      }
    }
  // unknown to Intl: keep it as a private-use code so it still works everywhere
  return `x-${lc.replace(/[^a-z]+/g, "").slice(0, 8)}` || undefined;
}

export interface Languages {
  /** Language codes; the first is the one the app opens in. "en" means the kit's own (English) words. */
  list: string[];
  /** language → key → text. Keys: "<screenId>:<block>:<path>" (screen words), "screen:<id>" (tab names), "app:tagline", "ui:<English>" (built-in words) */
  strings: Record<string, Record<string, string>>;
  /** language → key → the English each translation was made from, to spot words changed since */
  sources?: Record<string, Record<string, string>>;
}

export const languagesOf = (p?: Project): Languages => p?.languages ?? { list: ["en"], strings: {} };
export const mainLang = (p?: Project) => languagesOf(p).list[0] ?? "en";
export const isRtl = (code: string) => langInfo(code).rtl ?? false;

/** Every English word in the app as the client has it now, by key (all sides, visible screens) */
export function sourceStrings(app: CatalogApp, p: Project): Record<string, string> {
  const out: Record<string, string> = {};
  const roles = app.roles?.length ? app.roles.map((r) => r.id) : [undefined];
  for (const role of roles)
    for (const { screen, blocks } of resolveScreens(app, p, role)) {
      out[`screen:${screen.id}`] = p.screenNames?.[screen.id]?.name ?? screen.name;
      for (const { block, index } of blocks)
        for (const leaf of textLeaves(block)) {
          const key = `${screen.id}:${index}:${leaf.path}`;
          const v = p.texts[key] ?? leaf.value;
          // emoji, prices and numbers stay as they are
          if (/[A-Za-z]{2}/.test(v)) out[key] = v;
        }
    }
  if (p.tagline) out["app:tagline"] = p.tagline;
  for (const s of UI_STRINGS as string[]) out[`ui:${s}`] = s;
  return out;
}

/** Keys of `lang` that are missing or were translated from English that has changed since */
export function staleKeys(app: CatalogApp, p: Project, lang: string): string[] {
  if (lang === "en") return [];
  const src = sourceStrings(app, p);
  const L = languagesOf(p);
  const have = L.strings[lang] ?? {};
  const from = L.sources?.[lang] ?? {};
  return Object.keys(src).filter((k) => !have[k] || (from[k] !== undefined && from[k] !== src[k]));
}

export function progressOf(app: CatalogApp, p: Project, lang: string) {
  const total = Object.keys(sourceStrings(app, p)).length;
  const stale = staleKeys(app, p, lang).length;
  return { total, done: total - stale, stale };
}

/** Project with languages changed */
export function withLanguages(p: Project, change: (l: Languages) => Languages): Project {
  return { ...p, languages: change(languagesOf(p)) };
}
export function addLanguage(p: Project, code: string, asMain = false): Project {
  return withLanguages(p, (l) => {
    const rest = l.list.filter((c) => c !== code);
    return { ...l, list: asMain ? [code, ...rest] : [...rest, code] };
  });
}
export function removeLanguage(p: Project, code: string): Project {
  return withLanguages(p, (l) => {
    const list = l.list.filter((c) => c !== code);
    return { ...l, list: list.length ? list : ["en"] };
  });
}
/** Save translations: also remembers the English each was made from */
export function putTranslations(p: Project, lang: string, entries: Record<string, string>, sources: Record<string, string>): Project {
  return withLanguages(p, (l) => ({
    ...l,
    strings: { ...l.strings, [lang]: { ...l.strings[lang], ...entries } },
    sources: { ...l.sources, [lang]: { ...l.sources?.[lang], ...Object.fromEntries(Object.keys(entries).map((k) => [k, sources[k] ?? ""])) } },
  }));
}

/**
 * English → translated, for the preview's translator. Built from the client's words and the built-in
 * ones, so text drawn anywhere (blocks, tabs, sheets, checkout) is shown in the language.
 */
export function dictionaryFor(app: CatalogApp, p: Project, lang: string): Map<string, string> {
  const dict = new Map<string, string>();
  if (lang === "en") return dict;
  const tr = languagesOf(p).strings[lang] ?? {};
  const src = sourceStrings(app, p);
  const orig = kitWords(app, p);
  for (const [k, en] of Object.entries(src)) {
    const t = tr[k];
    if (!t || t === en) continue;
    dict.set(en.trim(), t);
    // some blocks draw the kit's own words even after the client typed over them: translate those too
    const o = orig[k];
    if (o && o !== en && !dict.has(o.trim())) dict.set(o.trim(), t);
  }
  return dict;
}

/** The kit's original words, by key (before the client's own edits) */
function kitWords(app: CatalogApp, p: Project): Record<string, string> {
  const out: Record<string, string> = {};
  const roles = app.roles?.length ? app.roles.map((r) => r.id) : [undefined];
  for (const role of roles)
    for (const { screen, blocks } of resolveScreens(app, p, role)) {
      out[`screen:${screen.id}`] = screen.name;
      for (const { block, index } of blocks) for (const leaf of textLeaves(block)) out[`${screen.id}:${index}:${leaf.path}`] = leaf.value;
    }
  return out;
}

/* ------------------------------------------------------------------ */
/* The preview's translator                                            */
/* ------------------------------------------------------------------ */

const SKIP = "script,style,textarea,input,select,code,[data-no-translate]";

/**
 * Translates text drawn inside `root` with `dict`, and keeps doing so as the preview changes.
 * Text the preview draws again (React re-renders) is translated again; the app's own state is never touched.
 */
export function translateLive(root: HTMLElement, dict: Map<string, string>): () => void {
  if (!dict.size) return () => undefined;
  // longest first, so "Continue to payment" wins over "Continue"
  const parts = [...dict.keys()].filter((k) => k.length >= 3).sort((a, b) => b.length - a.length);
  const tr = (text: string): string | undefined => {
    const t = text.trim();
    if (!t || !/[A-Za-z]/.test(t)) return undefined;
    const exact = dict.get(t);
    if (exact !== undefined) return text.replace(t, exact);
    // "Checkout · ₹240", "View cart →": translate the known pieces inside
    let out = text;
    let hit = false;
    for (const k of parts) {
      if (!out.includes(k)) continue;
      const re = new RegExp(`(^|[^A-Za-z])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`, "g");
      if (re.test(out)) {
        out = out.replace(re, (_m, pre) => pre + dict.get(k));
        hit = true;
      }
    }
    // only when that leaves no English behind: "Book a slot" must not become half Hindi
    return hit && !/[A-Za-z]{2}/.test(out) ? out : undefined;
  };
  const doNode = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const el = n.parentElement;
      if (!el || el.closest(SKIP)) return;
      const t = tr(n.nodeValue ?? "");
      if (t !== undefined && t !== n.nodeValue) n.nodeValue = t;
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as HTMLElement;
      if (el.closest(SKIP) && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
      for (const attr of ["placeholder", "aria-label", "title"]) {
        const v = el.getAttribute(attr);
        const t = v && tr(v);
        if (t && t !== v) el.setAttribute(attr, t);
      }
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let c = w.nextNode(); c; c = w.nextNode()) {
        if (c.nodeType === Node.TEXT_NODE) doNode(c);
        else {
          const e = c as HTMLElement;
          for (const attr of ["placeholder", "aria-label"]) {
            const v = e.getAttribute(attr);
            const t = v && tr(v);
            if (t && t !== v) e.setAttribute(attr, t);
          }
        }
      }
    }
  };
  doNode(root);
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") doNode(m.target);
      else m.addedNodes.forEach(doNode);
    }
  });
  mo.observe(root, { subtree: true, childList: true, characterData: true });
  return () => mo.disconnect();
}

/**
 * The store app's screens in each language, for the blueprint: the same screens as
 * appScreensFor, with every word swapped for its translation.
 */
export function localizeValue<T>(value: T, screenId: string, index: number, strings: Record<string, string>): T {
  const copy = structuredClone(value) as unknown as Record<string, unknown>;
  const prefix = `${screenId}:${index}:`;
  for (const [key, v] of Object.entries(strings)) {
    if (!key.startsWith(prefix)) continue;
    const parts = key.slice(prefix.length).split(".");
    let cur: unknown = copy;
    for (const part of parts.slice(0, -1)) cur = cur && typeof cur === "object" ? (cur as Record<string, unknown>)[part] : undefined;
    if (cur && typeof cur === "object") (cur as Record<string, unknown>)[parts[parts.length - 1]] = v;
  }
  return copy as unknown as T;
}
