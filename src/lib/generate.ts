import { CATALOG } from "../catalog";
import { ADDONS } from "../catalog/addons";
import type { CatalogApp, Screen } from "../catalog/types";
import { stem, tokenize, type IdeaAnalysis } from "./match";
import { suggestNames } from "./names";
import type { ImportedScreen } from "./project";

/**
 * Idea → custom app. Starts from the best-matching kit, then borrows screens from
 * other kits that cover the parts of the idea the base kit doesn't, and adds the
 * power-ups and name the idea asks for. Runs in the browser, no AI key needed.
 */

export interface Borrowed extends ImportedScreen {
  kitName: string;
  kitIcon: string;
  screenName: string;
  screenIcon: string;
  /** Idea words this screen covers */
  covers: string[];
}

export interface IdeaPlan {
  base: CatalogApp;
  name: string;
  tagline: string;
  addons: string[];
  borrowed: Borrowed[];
  /** Idea words covered by the base kit */
  baseCovers: string[];
  /** Idea words nothing covers yet */
  uncovered: string[];
}

/** Every bit of visible text on a screen */
function screenText(s: Screen): string {
  const out: string[] = [s.name, s.id.replace(/-/g, " ")];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => k !== "type" && k !== "feature" && walk(x));
  };
  s.blocks.forEach(walk);
  return out.join(" ");
}

/** Idea words that call for a specific interactive block */
const WANTS_BLOCK: [RegExp, string[]][] = [
  [/^(quiz|quizzes|test|tests|mock|exam|trivia)$/, ["quiz"]],
  [/^(flashcard|flashcards|revision|revise)$/, ["flashcards"]],
  [/^(live|stream|streaming|darshan|broadcast)$/, ["live", "player"]],
  [/^(timer|workout|interval|pomodoro|focus|breathing|meditation)$/, ["timer"]],
  [/^(seat|seats|seating|table|tables|desk|desks|slot|slots)$/, ["seats", "calendar"]],
  [/^(reel|reels|video|videos|shorts|clip|clips)$/, ["reels", "player"]],
  [/^(feed|community|post|posts|social|members)$/, ["feed", "stories"]],
  [/^(story|stories|status)$/, ["stories"]],
  [/^(track|tracking|tracker|delivery|deliveries|status)$/, ["tracker"]],
  [/^(streak|streaks|habit|habits|daily)$/, ["streak"]],
  [/^(poll|polls|vote|voting|survey)$/, ["poll"]],
  [/^(ticket|tickets|pass|passes|qr|entry|checkin)$/, ["qr"]],
  [/^(music|song|songs|podcast|audio|radio|bhajan)$/, ["player"]],
  [/^(swipe|match|matching|shortlist)$/, ["swipe"]],
  [/^(ai|assistant|chatbot|bot|gpt)$/, ["ai"]],
  [/^(voice|record|recording|transcribe|transcript)$/, ["record"]],
  [/^(task|tasks|board|kanban|pipeline)$/, ["kanban", "checklist"]],
  [/^(checklist|todo|todos|packing)$/, ["checklist"]],
  [/^(makeover|before|after|edit|editor|retouch)$/, ["compare"]],
  [/^(sale|flash|countdown|deal|deals|offer|offers)$/, ["countdown", "carousel"]],
  [/^(rewards|reward|loyalty|points|cashback|stamps)$/, ["streak", "progress"]],
];
const FILLER = new Set(["worker", "workers", "people", "person", "personal", "problem", "problems", "everyday", "powered", "business", "service", "services", "customer", "customers", "user", "users", "online", "local", "city", "town", "india", "indian", "simple", "smart", "best", "small", "big", "office", "home", "shop", "store", "platform", "system", "manage", "management"]);

/** Headline text only: screen name, block titles, labels and CTAs */
function headlineText(s: Screen): string {
  const out: string[] = [s.name, s.id.replace(/-/g, " ")];
  for (const b of s.blocks) {
    const r = b as unknown as Record<string, unknown>;
    for (const k of ["title", "label", "cta", "question", "prompt", "text"]) if (typeof r[k] === "string") out.push(r[k] as string);
  }
  return out.join(" ");
}

const GENERIC_SCREENS = /^(home|explore|discover|dashboard|profile|me|account|settings|today)$/i;

export function cleanTagline(idea: string, name?: string) {
  // "called Pink Paws" takes a second word only when it is capitalised, so "called TownEats with UPI" keeps "with UPI"
  let t = idea.replace(/\b[Cc]alled\s+\S+(\s+[A-Z]\S*)?|\b[Nn]amed\s+\S+(\s+[A-Z]\S*)?/, " ").replace(/\s+/g, " ").trim();
  if (name) t = t.replace(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), " ").replace(/\s+/g, " ").trim();
  t = t.replace(/^(i want|i need|build|make|create)\s+(an?\s+)?(app\s+)?(for\s+)?/i, "").replace(/^(an?\s+)/i, "").replace(/^[.,\-–\s]+/, "");
  // "food delivery app for my town" reads better as "food delivery for my town"
  t = t.replace(/\b(app|application)\s+(for|to|with|where|that)\b/i, "$2");
  // a comma before the extras: "for my town, with UPI payments"
  t = t.replace(/\s+(with|including|plus)\s+/i, (m, w, i: number) => (i > 12 ? `, ${w} ` : m));
  t = t.replace(/[\s,.;:–-]+$/, "");
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > 70 ? `${t.slice(0, 67).trim()}…` : t;
}

export function planFromIdea(idea: string, analysis: IdeaAnalysis): IdeaPlan | null {
  const top = analysis.results[0];
  if (!top) return null;
  const base = top.app;
  const addonWords = new Set(ADDONS.flatMap((a) => a.aliases.flatMap((al) => tokenize(al))));
  const covered = new Set([...top.matchedWords, ...top.relatedWords]);
  const nameWords = new Set(tokenize(analysis.suggestedName ?? ideaBrand(idea) ?? ""));
  let uncovered = analysis.understood.filter((w) => !covered.has(w) && !addonWords.has(w) && !FILLER.has(w) && !nameWords.has(w) && w.length > 2);
  // words asking for an interactive feature still count when the base kit lacks that feature
  for (const w of analysis.understood) {
    const want = WANTS_BLOCK.find(([re]) => re.test(w))?.[1];
    if (want && !uncovered.includes(w) && !base.screens.some((s) => s.blocks.some((b) => want.includes(b.type)))) uncovered.push(w);
  }

  const borrowed: Borrowed[] = [];
  const usedKits = new Set([base.id]);
  const baseScreenNames = new Set(base.screens.map((s) => s.name.toLowerCase()));

  // Candidate screens from the other good matches, main side only
  const candidates = analysis.results.slice(1, 14).flatMap((r) =>
    r.app.screens
      .filter((s, i) => (!s.role || s.role === r.app.roles?.[0]?.id) && !(i === 0 && GENERIC_SCREENS.test(s.name)) && !GENERIC_SCREENS.test(s.name))
      .map((s) => ({ app: r.app, screen: s, words: new Set(tokenize(headlineText(s)).map(stem)), all: new Set(tokenize(screenText(s)).map(stem)), types: new Set(s.blocks.map((b) => b.type)) })),
  );

  while (uncovered.length && borrowed.length < 3) {
    let best: { c: (typeof candidates)[number]; covers: string[]; score: number } | null = null;
    for (const c of candidates) {
      if (usedKits.has(c.app.id) || baseScreenNames.has(c.screen.name.toLowerCase())) continue;
      const covers: string[] = [];
      let score = 0;
      for (const w of uncovered) {
        const t = stem(w);
        const hit = (set: Set<string>) => [...set].some((x) => x === t || (t.length >= 5 && (x.startsWith(t) || t.startsWith(x))));
        const want = WANTS_BLOCK.find(([re]) => re.test(w))?.[1];
        let sc = 0;
        if (want && want.some((ty) => c.types.has(ty as never))) sc += 4; // has the interactive feature the idea asks for
        if (hit(c.words)) sc += 3; // named in the screen's headings
        else if (sc && hit(c.all)) sc += 1;
        if (sc >= 3) {
          covers.push(w);
          score += sc;
        }
      }
      if (covers.length && (!best || score > best.score)) best = { c, covers, score };
    }
    if (!best) break;
    borrowed.push({
      kitId: best.c.app.id,
      screenId: best.c.screen.id,
      kitName: best.c.app.name,
      kitIcon: best.c.app.icon,
      screenName: best.c.screen.name,
      screenIcon: best.c.screen.icon,
      covers: best.covers,
    });
    usedKits.add(best.c.app.id);
    uncovered = uncovered.filter((w) => !best!.covers.includes(w));
  }

  // Second pass: an idea asking for an interactive feature ("quiz", "live stream") gets it
  // from any kit in the catalogue that has it, even if that kit is unrelated otherwise.
  for (const w of [...uncovered]) {
    if (borrowed.length >= 4) break;
    const want = WANTS_BLOCK.find(([re]) => re.test(w))?.[1];
    if (!want) continue;
    let pick: { app: CatalogApp; screen: Screen; score: number } | null = null;
    for (const app of CATALOG) {
      if (usedKits.has(app.id)) continue;
      app.screens.forEach((sc, i) => {
        if ((sc.role && sc.role !== app.roles?.[0]?.id) || (i === 0 && GENERIC_SCREENS.test(sc.name))) return;
        const n = sc.blocks.filter((b) => b.type === want[0]).length;
        if (!n) return;
        // prefer screens built around the feature, and kits in the same category
        const score = n * 2 + (app.category === base.category ? 3 : 0) + (sc.blocks.length <= 8 ? 1 : 0);
        if (!pick || score > pick.score) pick = { app, screen: sc, score };
      });
    }
    const chosen = pick as { app: CatalogApp; screen: Screen; score: number } | null;
    if (!chosen) continue;
    borrowed.push({ kitId: chosen.app.id, screenId: chosen.screen.id, kitName: chosen.app.name, kitIcon: chosen.app.icon, screenName: chosen.screen.name, screenIcon: chosen.screen.icon, covers: [w] });
    usedKits.add(chosen.app.id);
    uncovered = uncovered.filter((x) => x !== w);
  }

  const brand = analysis.suggestedName || ideaBrand(idea);
  const name = brand || suggestNames(base, "", idea.length * 7919)[0] || base.name;
  return {
    base,
    name,
    tagline: cleanTagline(idea, brand) || base.tagline,
    addons: analysis.suggestedAddons,
    borrowed,
    baseCovers: [...top.matchedWords],
    uncovered,
  };
}

/** A brand-looking word in the idea: "FixMate", "DabbaGo", "QuickKart" */
const NOT_NAMES = new Set(["whatsapp", "youtube", "linkedin", "instagram", "facebook", "paytm", "phonepe", "gpay", "googlepay", "iphone", "ipad", "macbook", "chatgpt", "openai", "tiktok", "makemytrip", "bookmyshow", "jiomart", "bigbasket", "swiggy", "zomato"]);
function ideaBrand(idea: string): string | undefined {
  const m = [...idea.matchAll(/\b([A-Z][a-z]+[A-Z][A-Za-z]+)\b/g)].map((x) => x[1]).find((w) => !NOT_NAMES.has(w.toLowerCase()));
  return m;
}
