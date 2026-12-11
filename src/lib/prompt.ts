import { CATALOG, screenRole } from "../catalog";
import type { CatalogApp, Screen } from "../catalog/types";
import { applyCommand } from "./commands";
import { stem, tokenize } from "./match";
import { allScreens, importId, resolveScreens, withImport, type ImportedScreen, type Look, type Project } from "./project";

/**
 * Prompt to change: plain-English requests for a picked template.
 * Clear requests are applied straight away (colours, names, wording, screens, features);
 * requests for something the app doesn't have yet come back as screens from other
 * templates for the client to pick from. Runs in the browser, no AI key needed.
 */

export interface PickOption extends ImportedScreen {
  kitName: string;
  kitIcon: string;
  screenName: string;
  screenIcon: string;
  /** What's on the screen, in plain words ("Quiz · Progress bar") */
  has: string[];
}
export interface PickGroup {
  /** The part of the request these options answer, e.g. "a loyalty screen" */
  ask: string;
  options: PickOption[];
}
export interface PromptResult {
  project: Project;
  changes: string[];
  picks: PickGroup[];
  missed: string[];
  /** Screen to show after the change */
  screen?: string;
  /** Closest things we can do, for requests we couldn't act on */
  suggest: string[];
}

/** Things the prompt can do, used to suggest the closest one when a request isn't understood */
const CAN_DO = [
  "make the icons realistic", "make the icons bigger", "brand-coloured icons", "flat pastel icons", "make the text bigger", "make the text smaller",
  "more space between things", "make it compact", "make it look premium", "make it bold and vibrant", "make it soft and minimal", "make it dark",
  "make it light", "use purple", "change the accent to gold", "rounded corners", "sharp corners", "serif font", "playful font", "side menu",
  "bottom tabs", "add a rewards screen", "add a quiz", "add customer reviews", "add a booking calendar", "add a chat screen", "add payments",
  "add an offers slider", "add a map", "rename Home to Explore", "move Offers first", "change the title to Welcome", "change the button to Book now",
  "call it ZenFit", "remove reviews", "hide a screen",
];

/** Look-and-feel words: "make the icons more realistic", "bigger text", "less cluttered", "premium" */
function lookFrom(raw: string): { look: Look; said: string[] } {
  // complaints mean the opposite: "the text is too small" asks for bigger text
  const c = raw.replace(/\btoo (small|tiny|little)\b/g, "bigger").replace(/\btoo (big|large|huge)\b/g, "smaller").replace(/\bhard to read\b/g, "bigger readable");
  const look: Look = {};
  const said: string[] = [];
  if (/\b(icons?|emojis?|images?|pictures?|photos?|graphics|illustrations?|visuals?|thumbnails?)\b/.test(c)) {
    if (/\b(realistic|real|3d|lifelike|life like|natural|detailed|rich|proper|actual)\b/.test(c)) (look.icons = "real"), said.push("🖼️ Icons → realistic 3D, no flat tiles");
    else if (/\b(brand|branded|coloured|colored|colourful|colorful|solid|bold)\b/.test(c)) (look.icons = "brand"), said.push("🎨 Icons → on your brand colour");
    else if (/\b(line|outline|minimal|clean|professional|sleek|less cartoonish|not cartoonish|cartoon\w*|childish|serious|modern)\b/.test(c)) (look.icons = "line"), said.push("✏️ Icons → clean line icons");
    else if (/\b(emoji|emojis|flat|tiles?|pastel|cute|soft|fun|playful)\b/.test(c)) (look.icons = "tiles"), said.push("🧩 Icons → emoji on pastel tiles");
    if (/\b(bigger|larger|big|large|huge|more visible)\b/.test(c)) (look.iconSize = "large"), said.push("🔍 Icons → bigger");
    else if (/\b(smaller|small|tiny|subtle)\b/.test(c)) (look.iconSize = "small"), said.push("🔎 Icons → smaller");
  }
  if (/\b(text|font size|letters|words|writing|readable|reading)\b/.test(c) && !/\b(change|replace)\b.*\bto\b/.test(c)) {
    if (/\b(bigger|larger|big|large|readable|easier to read|elderly|old people)\b/.test(c)) (look.text = "large"), said.push("🔠 Text → bigger");
    else if (/\b(smaller|small|tiny|compact)\b/.test(c)) (look.text = "small"), said.push("🔡 Text → smaller");
  }
  if (/\b(spac\w*|compact|tight|dense|airy|roomy|breath\w*|clutter\w*|crowded|cramped|packed)\b/.test(c)) {
    if (/\b(compact|tight|dense|less space|fit more)\b/.test(c)) (look.density = "compact"), said.push("📏 Spacing → compact");
    else (look.density = "roomy"), said.push("🌬️ Spacing → roomier, less cluttered");
  }
  // "make the layout more visible / clearer / easier to see": everything bigger with room to breathe
  if (!said.length && /\b(visible|visibility|clearer|clear|easier to see|easy to see|can'?t see|cannot see|legible|readable|zoom|larger|bigger|more prominent|stand out)\b/.test(c) && /\b(layout|everything|app|screen|screens|ui|design|page|things|it|all|content)\b/.test(c)) {
    look.text = "large";
    look.iconSize = "large";
    look.density = "roomy";
    said.push("🔠 Text → bigger", "🔍 Icons → bigger", "🌬️ Spacing → roomier");
    return { look, said };
  }
  // vague "make it look better": the polish package
  if (!said.length && /\b(nicer|prettier|better|beautiful|attractive|polished|professional|good looking|better looking|real app|realistic|less basic|not basic)\b/.test(c) && !/\b(faster|speed|quick)\b/.test(c)) {
    look.icons = "line";
    look.design = "glass";
    said.push("✏️ Icons → clean line icons", "💎 Design → premium glass");
    return { look, said };
  }
  if (/\b(editorial|newspaper|news style|magazine|professional|serious|corporate|less cartoon\w*|not cartoon\w*|cartoonish|childish|too playful|grown up)\b/.test(c)) (look.design = "editorial"), said.push("📰 Design → clean editorial");
  else if (/\b(premium|luxury|luxurious|elegant|glass\w*|sleek|modern|classy|high end|expensive)\b/.test(c)) (look.design = "glass"), said.push("💎 Design → premium glass");
  else if (/\b(vibrant|punchy|loud|energetic|bold design|bolder|eye catching|eye-catching)\b/.test(c)) (look.design = "bold"), said.push("⚡ Design → bold & vibrant");
  else if (/\b(minimal|minimalist|calm|subtle|clean|soft design|softer)\b/.test(c)) (look.design = "soft"), said.push("🍃 Design → soft & minimal");
  return { look, said };
}

function closest(req: string): string[] {
  const w = new Set(tokenize(req).map(stem));
  return CAN_DO.map((x) => ({ x, n: tokenize(x).map(stem).filter((t) => w.has(t)).length }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4)
    .map((r) => r.x);
}

const BLOCK_WORDS: Record<string, string> = {
  stories: "Stories", feed: "Posts feed", reels: "Short videos", player: "Player", quiz: "Quiz", flashcards: "Flashcards",
  timer: "Timer", countdown: "Countdown", tracker: "Live tracking", seats: "Seat picker", swipe: "Swipe cards", poll: "Poll",
  carousel: "Offers slider", compare: "Before / after", qr: "QR pass", streak: "Streak", checklist: "Checklist", live: "Live",
  ai: "AI assistant", record: "Voice recorder", kanban: "Board", counter: "Counter", calendar: "Booking calendar", chat: "Chat",
  form: "Form", map: "Map", stats: "Stats", chart: "Chart", progress: "Progress bar", cards: "Cards", list: "List", table: "Table",
};
/** Words that ask for an interactive feature, so "add a quiz" finds quiz screens even when no screen is named "quiz" */
const WANTS: [RegExp, string[]][] = [
  [/^(quiz|quizz|test|mock|exam|trivia)/, ["quiz"]], [/^(flashcard|revis)/, ["flashcards"]], [/^(live|stream|broadcast)/, ["live", "player"]],
  [/^(timer|workout|pomodoro|breath|meditat)/, ["timer"]], [/^(seat|table|desk|slot)/, ["seats", "calendar"]], [/^(reel|video|short|clip)/, ["reels", "player"]],
  [/^(feed|communit|post|social)/, ["feed", "stories"]], [/^(stor|status)/, ["stories"]], [/^(track|deliver)/, ["tracker", "map"]],
  [/^(streak|habit|daily)/, ["streak"]], [/^(poll|vote|survey)/, ["poll", "form"]], [/^(ticket|pass|qr|entry|checkin)/, ["qr"]],
  [/^(music|song|podcast|audio|radio)/, ["player"]], [/^(swipe|match)/, ["swipe"]], [/^(ai|assistant|chatbot|bot)$/, ["ai"]],
  [/^(voice|record|transcri)/, ["record"]], [/^(task|board|kanban|pipeline)/, ["kanban", "checklist"]], [/^(checklist|todo)/, ["checklist"]],
  [/^(makeover|before|edit|retouch)/, ["compare"]], [/^(sale|flash|countdown|deal|offer)/, ["countdown", "carousel"]],
  [/^(reward|loyalt|point|cashback|stamp)/, ["streak", "progress"]], [/^(book|appoint|schedul|calendar)/, ["calendar"]],
  [/^(map|locat|nearby|direction)/, ["map"]], [/^(chat|messag|support)/, ["chat"]], [/^(report|analytic|insight|chart)/, ["chart", "stats"]],
];
const NOISE = new Set(["add", "screen", "screens", "page", "pages", "tab", "tabs", "section", "like", "with", "want", "need", "give", "include", "some", "new", "also", "please", "can", "you", "the", "app", "where", "user", "users", "customer", "customers", "feature", "option", "one", "put"]);
const GENERIC = /^(home|explore|discover|dashboard|profile|me|account|settings|today)$/i;

const lc = (s: string) => s.toLowerCase().trim();
const strip = (s: string) => s.replace(/^["“'‘]|["”'’.!]$/g, "").trim();

/** Every text leaf of a block with its edit path ("items.0.title"), the same keys the preview's tap-to-edit uses */
export function textLeaves(v: unknown, path = ""): { path: string; value: string }[] {
  if (typeof v === "string") return path ? [{ path, value: v }] : [];
  if (Array.isArray(v)) return v.flatMap((x, i) => textLeaves(x, path ? `${path}.${i}` : String(i)));
  if (v && typeof v === "object")
    return Object.entries(v).flatMap(([k, x]) => (["type", "feature", "emoji", "avatar", "icon", "kind", "layout"].includes(k) ? [] : textLeaves(x, path ? `${path}.${k}` : k)));
  return [];
}

/** The app's screens (every side, hidden ones too) with what they're called now */
function screensOf(app: CatalogApp, p: Project) {
  return allScreens(app, p).map(({ screen }) => ({ id: screen.id, orig: screen.name, name: p.screenNames?.[screen.id]?.name ?? screen.name, icon: p.screenNames?.[screen.id]?.icon ?? screen.icon }));
}
function findScreen(app: CatalogApp, p: Project, words: string) {
  const w = lc(words).replace(/^(the|my|a)\s+/, "").replace(/\s+(screen|tab|page)$/, "");
  if (!w) return undefined;
  const list = screensOf(app, p);
  return (
    list.find((s) => lc(s.name) === w) ??
    list.find((s) => lc(s.orig) === w) ??
    list.find((s) => lc(s.name).includes(w) || w.includes(lc(s.name))) ??
    list.find((s) => lc(s.orig).includes(w) || w.includes(lc(s.orig)))
  );
}

/** Screens from any template that answer "add a loyalty screen", best first, one per kit */
export function templateScreensFor(ask: string, app: CatalogApp, p: Project, limit = 3): PickOption[] {
  const words = tokenize(ask).filter((w) => !NOISE.has(w) && w.length > 1);
  if (!words.length) return [];
  const stems = words.map(stem);
  const wantTypes = new Set(words.flatMap((w) => WANTS.find(([re]) => re.test(w))?.[1] ?? []));
  // "like Swiggy" / "from the gym app": prefer kits whose name or inspiration matches
  const likeKit = CATALOG.filter((k) => words.some((w) => w.length > 3 && (lc(k.name).includes(w) || (k.inspiredBy ?? []).some((x) => x.toLowerCase().includes(w)))));
  const have = new Set([...(p.imports ?? []).map(importId)]);
  const hit = (set: string[], t: string) => set.some((x) => x === t || (t.length >= 4 && (x.startsWith(t) || t.startsWith(x))));

  const scored: (PickOption & { score: number })[] = [];
  for (const kit of CATALOG) {
    if (kit.id === app.id) continue;
    kit.screens.forEach((sc: Screen) => {
      if (GENERIC.test(sc.name) || have.has(importId({ kitId: kit.id, screenId: sc.id }))) return;
      const featureNames = kit.features.filter((f) => f.screen === sc.id).map((f) => f.name);
      const head = tokenize([sc.name, ...featureNames, ...sc.blocks.map((b) => (b as { title?: string; label?: string }).title ?? (b as { label?: string }).label ?? "")].join(" ")).map(stem);
      const own = tokenize([sc.name, ...featureNames].join(" ")).map(stem);
      const body = tokenize(JSON.stringify(sc.blocks)).map(stem);
      const types = sc.blocks.map((b) => b.type);
      let score = 0;
      for (const t of stems) score += hit(own, t) ? 5 : hit(head, t) ? 3 : hit(body, t) ? 1 : 0;
      const typeHits = types.filter((t) => wantTypes.has(t)).length;
      score += Math.min(typeHits, 2) * 3;
      if (!score) return;
      if (likeKit.includes(kit)) score += 3;
      if (kit.category === app.category) score += 1;
      // a side of the app the client's customers would see
      const role = screenRole(kit, sc);
      if (role && role !== kit.roles?.[0]?.id) score -= 2;
      scored.push({
        kitId: kit.id, screenId: sc.id, kitName: kit.name, kitIcon: kit.icon, screenName: sc.name, screenIcon: sc.icon,
        has: [...new Set(types.map((t) => BLOCK_WORDS[t]).filter(Boolean))].slice(0, 3), score,
      });
    });
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0]?.score ?? 0;
  const out: PickOption[] = [];
  const kits = new Set<string>();
  for (const s of scored) {
    if (s.score < Math.max(3, top * 0.45) || kits.has(s.kitId)) continue;
    kits.add(s.kitId);
    const { score: _s, ...opt } = s;
    void _s;
    out.push(opt);
    if (out.length >= limit) break;
  }
  return out;
}

/** Split a request into parts, keeping quoted text ("change “Book now” to “Reserve”") in one piece */
function clausesOf(input: string): string[] {
  const quoted: string[] = [];
  const safe = input.replace(/["“'‘][^"”'’]{1,80}["”'’]/g, (m) => `\u0000${quoted.push(m) - 1}\u0000`);
  return safe
    .split(/\s*(?:;|\.\s|\band then\b|\bthen\b|\band also\b|\balso\b|(?:,|\band\b|,\s*and\b)(?=\s*(?:add|remove|make|change|rename|move|show|hide|call|name|use|switch|turn|put|replace|give|set|bring|drop|delete|unhide|restore|include|enable|disable)\b))\s*/i)
    .map((c) => c.replace(/\u0000(\d+)\u0000/g, (_, i) => quoted[+i]).trim())
    .filter(Boolean);
}

export function interpretPrompt(input: string, start: Project, app: CatalogApp, ctx: { screenId?: string; role?: string } = {}): PromptResult {
  let p: Project = structuredClone(start);
  const changes: string[] = [];
  const picks: PickGroup[] = [];
  const missed: string[] = [];
  /** requests nothing matched, for "closest things I can do" */
  const unknown: string[] = [];
  let screen: string | undefined;
  let lastVerb: "add" | "remove" | null = null;

  const visible = () => resolveScreens(app, p, ctx.role);
  const current = () => visible().find((s) => s.screen.id === ctx.screenId) ?? visible()[0];
  const setText = (key: string, value: string) => (p = { ...p, texts: { ...p.texts, [key]: value } });

  // "rename Book to Reserve and move it first": "it" is the screen just talked about
  const screenFor = (words: string) => {
    if (/^(it|this|that|this screen|that screen|this tab|that tab|this page)$/i.test(words.trim())) {
      const id = screen ?? ctx.screenId;
      return id ? screensOf(app, p).find((x) => x.id === id) : undefined;
    }
    const ord = words.trim().toLowerCase().match(/^(?:the\s+)?(first|second|third|fourth|fifth|last)(?:\s+(?:tab|screen|page))?$/);
    if (ord) {
      const tabs = resolveScreens(app, p, ctx.role ?? app.roles?.[0]?.id);
      const i = ord[1] === "last" ? tabs.length - 1 : ["first", "second", "third", "fourth", "fifth"].indexOf(ord[1]);
      const t = tabs[i];
      return t ? screensOf(app, p).find((x) => x.id === t.screen.id) : undefined;
    }
    return findScreen(app, p, words);
  };

  for (const raw of clausesOf(input)) {
    const c = lc(raw);
    let m: RegExpMatchArray | null;

    // ---- wording: change "Book now" to "Reserve a table"
    if ((m = raw.match(/^(?:change|replace|swap|update|edit)\s+(["“'‘].+?["”'’])\s+(?:to|with|into|for|→|->)\s+(.+)$/i))) {
      const from = strip(m[1]);
      const to = strip(m[2]);
      let n = 0;
      for (const s of resolveScreens(app, p)) {
        for (const { block, index } of s.blocks) {
          for (const leaf of textLeaves(block)) {
            const key = `${s.screen.id}:${index}:${leaf.path}`;
            const shown = p.texts[key] ?? leaf.value;
            if (!lc(shown).includes(lc(from))) continue;
            const next = lc(shown) === lc(from) ? to : shown.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), to);
            setText(key, next);
            n++;
            screen ??= s.screen.id;
          }
        }
      }
      if (n) changes.push(`✍️ “${from}” → “${to}”${n > 1 ? ` (${n} places)` : ""}`);
      else missed.push(`I couldn't find “${from}” on any screen`);
      continue;
    }

    // ---- wording on the screen in view: change the title / button / subtitle to …
    if ((m = raw.match(/^(?:change|set|make|update|rename)\s+(?:the\s+)?(?:(.+?)(?:'s|\s+screen's)\s+)?(title|heading|headline|greeting|welcome|subtitle|sub ?heading|tagline line|button|cta|button text|banner)(?:\s+text)?\s+(?:to|say|says|read|:)\s+(.+)$/i))) {
      const target = m[1] ? screenFor(m[1]) : undefined;
      const s = target ? visible().find((v) => v.screen.id === target.id) ?? resolveScreens(app, p).find((v) => v.screen.id === target.id) : current();
      const what = lc(m[2]);
      const to = strip(m[3]);
      if (s) {
        const want: [string, string][] = /button|cta/.test(what)
          ? [["button", "label"], ["hero", "cta"]]
          : /sub/.test(what)
            ? [["header", "subtitle"], ["hero", "subtitle"]]
            : /banner/.test(what)
              ? [["banner", "text"]]
              : [["header", "title"], ["hero", "title"]];
        const found = want.map(([type, field]) => ({ field, b: s.blocks.find(({ block }) => block.type === type) })).find((x) => x.b);
        if (found?.b) {
          setText(`${s.screen.id}:${found.b.index}:${found.field}`, to);
          changes.push(`✍️ ${s.screen.name} ${what} → “${to}”`);
          screen = s.screen.id;
          continue;
        }
      }
      missed.push(`There's no ${what} on ${s ? `the ${s.screen.name} screen` : "this screen"} to change`);
      continue;
    }

    // ---- rename a screen: rename Menu to Services / call the Offers tab Deals
    if ((m = raw.match(/^(?:rename|call)\s+(?:the\s+)?(.+?)\s+(?:screen|tab|page)\s+(?:to\s+|as\s+)?(.+)$/i)) || (m = raw.match(/^rename\s+(?:the\s+)?(.+?)\s+(?:to|as)\s+(.+)$/i))) {
      const isApp = /^(it|the app|app|my app|this app)$/i.test(m[1].trim());
      const s = isApp ? undefined : screenFor(m[1]);
      if (!s && !isApp) {
        missed.push(`There's no “${m[1]}” screen to rename`);
        continue;
      }
      if (s) {
        const to = strip(m[2]).replace(/\s+(screen|tab|page)$/i, "");
        const name = to.charAt(0).toUpperCase() + to.slice(1);
        if (lc(name) === lc(s.name)) {
          changes.push(`✅ ${s.name} is already called that`);
          continue;
        }
        p = { ...p, screenNames: { ...p.screenNames, [s.id]: { ...p.screenNames?.[s.id], name } } };
        changes.push(`🏷️ ${s.name} tab → ${name}`);
        screen = s.id;
        continue;
      }
    }

    // ---- tab icon: give the Offers tab a 🎁 icon
    const emoji = raw.match(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/u)?.[0];
    if (emoji && /\b(tab|screen|page)\b/.test(c)) {
      const s = screensOf(app, p).find((x) => c.includes(lc(x.name)));
      if (s) {
        p = { ...p, screenNames: { ...p.screenNames, [s.id]: { ...p.screenNames?.[s.id], icon: emoji } } };
        changes.push(`${emoji} ${s.name} tab icon`);
        screen = s.id;
        continue;
      }
    }

    // ---- order: move Offers first / put Book after Menu
    if ((m = raw.match(/^(?:move|put|place|bring)\s+(?:the\s+)?(.+?)\s+(?:screen\s+|tab\s+|page\s+)?(first|to the (?:front|start|top|beginning)|at the (?:front|start|top)|last|to the (?:end|back|bottom)|at the (?:end|bottom)|(before|after)\s+(?:the\s+)?(.+?))(?:\s+(?:screen|tab|page))?$/i))) {
      const s = screenFor(m[1]);
      const other = m[4] ? screenFor(m[4]) : undefined;
      if (s && (!m[3] || other)) {
        const order = p.screenOrder.filter((x) => x !== s.id);
        let at = /first|front|start|top|beginning/.test(lc(m[2])) ? 0 : order.length;
        if (other) at = order.indexOf(other.id) + (lc(m[3]) === "after" ? 1 : 0);
        order.splice(Math.max(0, at), 0, s.id);
        p = { ...p, screenOrder: order };
        changes.push(`↕️ ${s.name} moved ${other ? `${lc(m[3])} ${other.name}` : at === 0 ? "first" : "last"}`);
        screen = s.id;
        continue;
      }
    }

    // ---- bring back a hidden screen
    if ((m = raw.match(/^(?:show|unhide|bring back|restore)\s+(?:the\s+)?(.+?)(?:\s+(?:screen|tab|page))?(?:\s+again)?$/i))) {
      const s = screenFor(m[1]);
      const owner = s ? app.features.find((f) => f.screen === s.id && p.disabledFeatures.includes(f.id)) : undefined;
      if (s && (p.hiddenScreens.includes(s.id) || owner)) {
        p = { ...p, hiddenScreens: p.hiddenScreens.filter((x) => x !== s.id), disabledFeatures: p.disabledFeatures.filter((x) => x !== owner?.id) };
        changes.push(`👀 ${s.name} screen is back`);
        screen = s.id;
        continue;
      }
    }

    // ---- remove a screen borrowed from another template
    if (/^(remove|delete|drop|hide|get rid of)\b/.test(c)) {
      const imp = (p.imports ?? []).find((i) => {
        const s = screensOf(app, p).find((x) => x.id === importId(i));
        return s && c.includes(lc(s.name));
      });
      if (imp) {
        const name = screensOf(app, p).find((x) => x.id === importId(imp))?.name;
        p = withImport(p, imp, false);
        changes.push(`➖ ${name} screen removed`);
        continue;
      }
    }

    // ---- "make it like WhatsApp": the look of the template inspired by it (the brand itself is never shown)
    if ((m = c.match(/\b(?:like|similar to|same as|feel of|style of|inspired by)\s+(?:the\s+)?([a-z0-9][a-z0-9 .&'-]{1,30}?)(?:\s+app)?$/))) {
      const brand = m[1].trim();
      const kit = CATALOG.find((k) => k.id !== app.id && (k.inspiredBy ?? []).some((x) => x.toLowerCase().includes(brand) || brand.includes(x.toLowerCase())));
      if (kit && !/^(add|include|give|i want|need)\b/.test(c)) {
        p = { ...p, theme: { ...kit.theme }, nav: p.nav };
        changes.push(`🎨 Colours, font and corners → the ${kit.name} template's look`);
        continue;
      }
    }

    // ---- not about looks or content: be straight about it
    if (/\b(faster|speed|slow|lag|load|loading|performance|quicker)\b/.test(c) && !/\b(add|delivery)\b/.test(c)) {
      missed.push("Speed isn't something you set here: the real app is built and tuned by our team, and it's fast by default");
      continue;
    }

    // ---- look & feel in everyday words
    const lk = lookFrom(c);
    const lookMatched = lk.said.length > 0;
    if (lookMatched) {
      p = { ...p, look: { ...p.look, ...lk.look } };
      changes.push(...lk.said);
    }

    // ---- everything the Magic bar already knows: colours, mode, fonts, corners, nav, name, features, power-ups
    const saysAdd = /^(add|include|enable|turn on|switch on|give( me)?|i (want|need)|we need|need|put in|show)\b/.test(c);
    const saysRemove = /^(remove|disable|turn off|switch off|drop|hide|delete|get rid of|no)\b/.test(c);
    const clause = !saysAdd && !saysRemove && lastVerb && raw.split(/\s+/).length <= 3 ? `${lastVerb} ${raw}` : raw;
    if (saysAdd) lastVerb = "add";
    else if (saysRemove) lastVerb = "remove";
    const adding = saysAdd || clause !== raw && lastVerb === "add";

    const res = applyCommand(clause, p, app);
    const useful = res.changes.filter((x) => !x.startsWith("✅"));
    const clauseWords = tokenize(clause).filter((w) => w.length > 3 && !NOISE.has(w)).map(stem);
    const clauseRelated = useful.some((d) => tokenize(d).map(stem).some((x) => clauseWords.some((w) => x.startsWith(w) || w.startsWith(x))));
    if (useful.length && !(adding && (res.missed.length || !clauseRelated))) {
      p = res.project;
      changes.push(...useful);
      const added = res.project.screenOrder.find((s) => !start.screenOrder.includes(s));
      screen ??= added;
      continue;
    }

    if (lookMatched) continue;

    // ---- something new: each item of "add a quiz, reviews and chat" is applied if the app has it,
    //      otherwise matching screens from other templates are offered to pick
    if (adding) {
      const rest = clause.replace(/^(add|include|enable|turn on|switch on|give( me)?|i (want|need)|we need|need|put in|show)\s+/i, "");
      const items = rest.split(/\s*(?:,|\band\b|\bplus\b|&)\s*/i).map((x) => x.replace(/^(an?|the|some)\s+/i, "").trim()).filter(Boolean);
      const left: string[] = [];
      for (const item of items) {
        const r = applyCommand(`add ${item}`, p, app);
        const done = r.changes.filter((x) => !x.startsWith("✅"));
        // a power-up that only matched on a side word ("card" → Payments for "loyalty card with stamps")
        // loses to template screens that are actually about the thing asked for
        const words = tokenize(item).filter((w) => w.length > 3 && !NOISE.has(w)).map(stem);
        const related = done.some((d) => tokenize(d).map(stem).some((x) => words.some((w) => x.startsWith(w) || w.startsWith(x))));
        if (done.length && !related && words.length > 1 && templateScreensFor(item, app, p).length) {
          picks.push({ ask: item, options: templateScreensFor(item, app, p) });
          continue;
        }
        if (done.length) {
          p = r.project;
          changes.push(...done);
          continue;
        }
        const options = templateScreensFor(item, app, p);
        if (options.length) picks.push({ ask: item, options });
        else if (r.changes.length) changes.push(...r.changes);
        else left.push(item);
      }
      if (left.length) missed.push(`I couldn't find anything for “${left.join("”, “")}” in the templates yet`);
      continue;
    }
    if (saysRemove && !res.changes.length) {
      missed.push(`There's nothing called “${raw.replace(/^(remove|disable|turn off|switch off|drop|hide|delete|get rid of|no)\s+(the\s+)?/i, "")}” in this app to remove`);
      continue;
    }
    if (res.changes.length) {
      changes.push(...res.changes);
      continue;
    }
    missed.push(`I can't do “${raw}” yet.`);
    unknown.push(raw);
  }

  const suggest = [...new Set((unknown.length ? unknown : missed).flatMap(closest))].slice(0, 4);
  return { project: p, changes, picks, missed, screen, suggest };
}

/** Prompts worth trying on this app, built from its own screens and text */
export function promptIdeas(app: CatalogApp, p: Project): string[] {
  const screens = resolveScreens(app, p, app.roles?.[0]?.id);
  const out: string[] = [];
  const second = screens[1]?.screen.name;
  if (second) out.push(`move ${second} first`);
  const header = screens[0]?.blocks.find(({ block }) => block.type === "header");
  if (header) out.push(`change the title to “Welcome back”`);
  const btn = screens.flatMap((s) => s.blocks).find(({ block }) => block.type === "button");
  if (btn) out.push(`change “${(btn.block as { label: string }).label}” to “Let's go”`);
  const extras = ["add a rewards screen", "add a quiz", "add customer reviews", "add an offers slider", "add a booking calendar", "add a chat screen"];
  out.push(...extras.filter((e) => !screens.some((s) => e.includes(lc(s.screen.name)))).slice(0, 3));
  out.push("make the icons realistic", "make it look premium", "make the text bigger", "make it dark and teal");
  return out.slice(0, 10);
}
