import { ADDONS } from "../catalog/addons";
import type { CatalogApp } from "../catalog/types";

/**
 * Idea → template matching. Runs fully in the browser, no API key needed.
 *
 * Each template is indexed from its name, tags, keywords, category, ideal-for list,
 * tagline, features and description (with different weights). The idea is split into
 * words, expanded with related concepts ("gym" → fitness, workout…), and every word is
 * scored against each template, rarer words counting more (IDF).
 */

const STOPWORDS = new Set(
  (
    "a an the and or but for of to in on at by with from into about as is are be been being was were " +
    "i me my we our us you your they them their it its this that these those there here " +
    "app apps application applications platform tool software system solution build building create make " +
    "want need would like looking help helps let lets allow allows can could should will just also " +
    "simple easy small big new good best some any all every each one more most very really " +
    "people users user customers customer someone where which who what when how so do does have has " +
    "idea something thing things kind type sort basically maybe please called named find near around get use using own run keep pick choose select everyday problem problems powered based personal"
  ).split(" "),
);

/** Idea word → related words that templates are likely to use */
const CONCEPTS: Record<string, string[]> = {
  gym: ["fitness", "workout", "membership", "trainer"],
  workout: ["fitness", "exercise", "training"],
  yoga: ["fitness", "class", "studio", "booking", "meditation"],
  trainer: ["fitness", "coach", "workout"],
  diet: ["nutrition", "fitness", "health", "meal"],
  doctor: ["healthcare", "appointment", "clinic", "consult"],
  hospital: ["healthcare", "doctor", "appointment", "clinic"],
  clinic: ["healthcare", "appointment", "doctor"],
  medicine: ["healthcare", "pharmacy", "doctor"],
  therapy: ["healthcare", "appointment", "consult", "booking"],
  restaurant: ["food", "menu", "order", "delivery"],
  cafe: ["food", "menu", "order"],
  tiffin: ["food", "meal", "delivery", "subscription"],
  grocery: ["delivery", "shopping", "order", "store"],
  kitchen: ["food", "delivery", "order"],
  sell: ["shop", "store", "ecommerce", "product"],
  selling: ["shop", "store", "ecommerce", "product"],
  shop: ["store", "ecommerce", "product", "cart"],
  store: ["shop", "ecommerce", "product"],
  marketplace: ["shop", "ecommerce", "listing", "seller"],
  clothes: ["fashion", "shop", "store", "product"],
  fashion: ["shop", "store", "clothing"],
  course: ["education", "learning", "lesson", "student"],
  teach: ["education", "course", "learning", "tutor"],
  tutor: ["education", "learning", "lesson", "booking"],
  school: ["education", "student", "class", "learning"],
  exam: ["education", "quiz", "test", "learning"],
  salon: ["beauty", "booking", "appointment"],
  barber: ["salon", "booking", "appointment", "grooming"],
  spa: ["beauty", "booking", "massage"],
  appointment: ["booking", "schedule", "calendar"],
  reservation: ["booking", "schedule"],
  concert: ["event", "ticket", "music"],
  wedding: ["event", "guest", "planner"],
  ticket: ["event", "booking"],
  house: ["property", "real estate", "rent", "listing"],
  flat: ["property", "rent", "apartment", "listing"],
  rent: ["property", "listing", "apartment"],
  property: ["real estate", "listing", "rent", "buy"],
  hostel: ["property", "rent", "booking", "stay"],
  money: ["finance", "budget", "expense", "payment"],
  expense: ["finance", "budget", "spending"],
  budget: ["finance", "expense", "saving"],
  invest: ["finance", "stock", "portfolio", "return"],
  investment: ["finance", "stock", "portfolio", "return"],
  loan: ["finance", "emi", "calculator"],
  trip: ["travel", "itinerary", "plan"],
  travel: ["trip", "itinerary", "hotel"],
  hotel: ["travel", "booking", "stay"],
  holiday: ["travel", "trip", "vacation"],
  job: ["hiring", "career", "recruitment", "candidate"],
  hire: ["hiring", "recruitment", "candidate", "job"],
  recruit: ["hiring", "candidate", "job"],
  resume: ["job", "candidate", "career"],
  task: ["productivity", "project", "todo", "team"],
  todo: ["task", "productivity", "list"],
  project: ["task", "team", "productivity", "board"],
  team: ["collaboration", "task", "workspace"],
  crm: ["sales", "lead", "customer", "pipeline"],
  sales: ["crm", "lead", "deal", "revenue"],
  lead: ["crm", "sales", "pipeline"],
  dashboard: ["analytics", "report", "kpi", "chart"],
  report: ["analytics", "dashboard", "insight"],
  analytics: ["dashboard", "report", "data", "insight"],
  complaint: ["ticket", "support", "helpdesk", "incident"],
  support: ["helpdesk", "ticket", "chat"],
  community: ["social", "group", "member", "post"],
  club: ["community", "member", "group", "event"],
  social: ["community", "post", "feed", "friend"],
  forum: ["community", "post", "discussion"],
  dog: ["pet", "vet", "walk"],
  cat: ["pet", "vet"],
  pet: ["vet", "animal", "care"],
  vet: ["pet", "appointment", "animal"],
  delivery: ["order", "track", "courier"],
  calculator: ["calculate", "tool", "finance"],
  cab: ["ride", "taxi", "driver"],
  taxi: ["ride", "cab", "driver"],
  auto: ["ride", "rickshaw", "driver"],
  bike: ["ride", "two-wheeler", "rental"],
  courier: ["parcel", "pickup", "delivery"],
  parcel: ["courier", "pickup", "delivery"],
  laundry: ["pickup", "wash", "ironing"],
  dhobi: ["laundry", "ironing"],
  turf: ["court", "sports", "booking", "slot"],
  cricket: ["turf", "sports", "booking"],
  football: ["turf", "sports", "booking"],
  temple: ["darshan", "puja", "donation", "devotional"],
  mandir: ["temple", "darshan", "puja"],
  church: ["community", "donation", "event"],
  ngo: ["volunteer", "donation", "charity"],
  charity: ["ngo", "donation", "volunteer"],
  shaadi: ["wedding", "event"],
  society: ["resident", "visitor", "maintenance", "apartment"],
  apartment: ["society", "resident", "flat"],
  kirana: ["grocery", "store", "delivery"],
  dukaan: ["store", "shop", "catalogue"],
  saree: ["fashion", "store", "catalogue"],
  whatsapp: ["chat", "message", "store"],
  billing: ["invoice", "gst", "inventory"],
  invoice: ["billing", "gst", "payment"],
  gst: ["billing", "invoice", "tax"],
  stock: ["inventory", "finance", "trading", "share"],
  udhaar: ["credit", "ledger", "khata"],
  khata: ["ledger", "credit"],
  attendance: ["staff", "payroll", "employee"],
  salary: ["payroll", "staff", "attendance"],
  receptionist: ["call", "phone", "voice", "appointment"],
  call: ["phone", "voice"],
  pdf: ["document", "docs", "chat"],
  chatbot: ["ai", "assistant", "bot"],
  podcast: ["audio", "episode", "show"],
  news: ["article", "story", "headline"],
  video: ["stream", "watch", "episode"],
  movie: ["stream", "video", "ott"],
  music: ["song", "playlist", "audio"],
  ev: ["charging", "charger", "electric"],
  parking: ["slot", "vehicle", "qr"],
  car: ["rental", "vehicle", "ride"],
  portfolio: ["website", "work", "showcase"],
  website: ["site", "page", "online"],
  blog: ["post", "article", "newsletter"],
  coaching: ["education", "course", "student", "batch"],
  tuition: ["class", "student", "batch", "fee"],
  library: ["book", "member", "issue"],
  astrology: ["consultation", "expert", "chat"],
  lawyer: ["consultation", "expert", "legal"],
  homestay: ["stay", "room", "booking"],
  tour: ["package", "trip", "itinerary"],
  meme: ["social", "post", "feed"],
  reels: ["short", "video", "creator"],
};

/** Platform hints */
const WEB_HINTS = ["website", "web", "portal", "dashboard", "desktop", "admin", "saas", "browser"];
const MOBILE_HINTS = ["mobile", "android", "ios", "iphone", "playstore", "appstore"];

export function stem(word: string): string {
  let w = word.toLowerCase();
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 6 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 5 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("es") && /(ch|sh|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return w;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z0-9₹]+/)
    .filter((w) => w.length > 1);
}

interface IndexedApp {
  app: CatalogApp;
  /** stemmed term → best field weight */
  terms: Map<string, number>;
  /** lowercase multi-word phrases from tags/keywords */
  phrases: string[];
  /** stemmed words in the kit's own name */
  nameTerms: Set<string>;
  /** stemmed term → feature names that contain it */
  featureTerms: Map<string, string[]>;
}

const FIELD_WEIGHTS = {
  name: 3,
  tags: 3,
  keywords: 2.5,
  category: 2,
  idealFor: 2,
  tagline: 1.4,
  featureName: 1.3,
  description: 1,
  featureDescription: 0.6,
  inspiredBy: 2.8,
  role: 1.1,
  channel: 0.8,
};

function addTerms(map: Map<string, number>, text: string, weight: number) {
  for (const raw of tokenize(text)) {
    if (STOPWORDS.has(raw)) continue;
    const t = stem(raw);
    if ((map.get(t) ?? 0) < weight) map.set(t, weight);
  }
}

function indexApp(app: CatalogApp): IndexedApp {
  const terms = new Map<string, number>();
  const featureTerms = new Map<string, string[]>();
  addTerms(terms, app.name, FIELD_WEIGHTS.name);
  app.tags.forEach((t) => addTerms(terms, t, FIELD_WEIGHTS.tags));
  (app.keywords ?? []).forEach((t) => addTerms(terms, t, FIELD_WEIGHTS.keywords));
  addTerms(terms, app.category, FIELD_WEIGHTS.category);
  app.idealFor.forEach((t) => addTerms(terms, t, FIELD_WEIGHTS.idealFor));
  addTerms(terms, app.tagline, FIELD_WEIGHTS.tagline);
  addTerms(terms, app.description, FIELD_WEIGHTS.description);
  // "an app like Swiggy": well-known apps the kit works like
  (app.inspiredBy ?? []).forEach((t) => addTerms(terms, t, FIELD_WEIGHTS.inspiredBy));
  (app.roles ?? []).forEach((r) => addTerms(terms, `${r.name} ${r.description}`, FIELD_WEIGHTS.role));
  (app.channels ?? []).forEach((c) => addTerms(terms, c, FIELD_WEIGHTS.channel));
  for (const f of app.features) {
    addTerms(terms, f.name, FIELD_WEIGHTS.featureName);
    addTerms(terms, f.description, FIELD_WEIGHTS.featureDescription);
    for (const raw of tokenize(`${f.name} ${f.description}`)) {
      if (STOPWORDS.has(raw)) continue;
      const t = stem(raw);
      const list = featureTerms.get(t) ?? [];
      if (!list.includes(f.name)) list.push(f.name);
      featureTerms.set(t, list);
    }
  }
  const phrases = [...app.tags, ...(app.keywords ?? []), ...(app.inspiredBy ?? [])]
    .map((p) => p.toLowerCase())
    .filter((p) => p.includes(" "));
  const nameTerms = new Set(tokenize(app.name).map(stem));
  return { app, terms, phrases, featureTerms, nameTerms };
}

export interface MatchResult {
  app: CatalogApp;
  /** 0–100, how well the template fits the idea */
  percent: number;
  /** Words from the idea that this template contains */
  matchedWords: string[];
  /** Words from the idea that this template only relates to ("gym" → fitness) */
  relatedWords: string[];
  /** Template features that relate to the idea */
  matchedFeatures: string[];
}

export interface IdeaAnalysis {
  results: MatchResult[];
  /** Power-ups the idea mentions (payments, chat…) */
  suggestedAddons: string[];
  /** A name if the idea says "called X" / "named X" */
  suggestedName?: string;
  platformHint?: "web" | "mobile";
  /** Meaningful words we understood */
  understood: string[];
}

let cachedIndex: { source: CatalogApp[]; index: IndexedApp[]; df: Map<string, number> } | null = null;

function getIndex(catalog: CatalogApp[]) {
  if (cachedIndex?.source === catalog) return cachedIndex;
  const index = catalog.map(indexApp);
  const df = new Map<string, number>();
  for (const ia of index) for (const t of ia.terms.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  cachedIndex = { source: catalog, index, df };
  return cachedIndex;
}

function termScore(ia: IndexedApp, term: string): number {
  const exact = ia.terms.get(term);
  if (exact) return exact;
  // prefix match for longer words: "photograph" ~ "photography"
  if (term.length >= 5) {
    let best = 0;
    for (const [t, w] of ia.terms) {
      if (t.length >= 5 && (t.startsWith(term) || term.startsWith(t))) best = Math.max(best, w * 0.7);
    }
    return best;
  }
  return 0;
}

export function analyzeIdea(idea: string, catalog: CatalogApp[]): IdeaAnalysis {
  const nameMatch = idea.match(/\b(?:called|named|name it|brand(?:ed)? as)\s+["“]?([A-Za-z0-9][\w &'-]{1,28}?)["”]?(?:[.,!?]|$|\s+(?:for|that|which|where|with|and)\b)/i);
  const suggestedName = nameMatch?.[1]?.trim();
  // The app's own name says nothing about what it does, so leave it out of matching
  const text = nameMatch ? idea.replace(nameMatch[0].replace(/\s+(?:for|that|which|where|with|and)$/i, ""), " ") : idea;

  const lower = text.toLowerCase();
  const words = tokenize(text).filter((w) => !STOPWORDS.has(w));
  const unique = [...new Set(words)];

  const webHits = unique.filter((w) => WEB_HINTS.includes(w)).length;
  const mobileHits = unique.filter((w) => MOBILE_HINTS.includes(w)).length;
  const platformHint = webHits > mobileHits ? "web" : mobileHits > webHits ? "mobile" : undefined;

  const suggestedAddons = ADDONS.filter((a) =>
    a.aliases.some((alias) => new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower)),
  ).map((a) => a.id);

  if (unique.length === 0) {
    return { results: [], suggestedAddons, suggestedName, platformHint, understood: [] };
  }

  const { index, df } = getIndex(catalog);
  const N = Math.max(index.length, 1);
  const idf = (t: string) => Math.log(1 + N / (df.get(t) ?? 0.5));

  // Feature words (payments, chat, quiz, live…) can be added to any kit, so they only
  // nudge the choice of kit; the business words ("salon", "tiffin") decide it.
  const SOFT = new Set([...ADDONS.flatMap((a) => a.aliases), "quiz", "quizzes", "flashcard", "flashcards", "live", "stream", "streaming", "timer", "feed", "reels", "poll", "polls", "streak", "swipe", "countdown", "rewards", "loyalty", "whatsapp"]);
  const allSoft = unique.every((w) => SOFT.has(w));
  const wt = (w: string) => (!allSoft && SOFT.has(w) ? 0.3 : 1);
  const scoreWords = unique;

  const scored = index.map((ia) => {
    let raw = 0;
    const matchedWords: string[] = [];
    const relatedWords: string[] = [];
    const matchedFeatures = new Set<string>();

    for (const word of scoreWords) {
      const t = stem(word);
      // a word in the kit's own name ("Salon & Spa Booking") is the strongest signal
      let s = termScore(ia, t) * idf(t) * (ia.nameTerms.has(t) ? 1.6 : 1);
      // related concepts count for less
      const related = CONCEPTS[word] ?? CONCEPTS[t] ?? [];
      let relatedBest = 0;
      for (const rel of related) {
        for (const part of tokenize(rel)) {
          const rt = stem(part);
          relatedBest = Math.max(relatedBest, termScore(ia, rt) * idf(rt) * 0.55);
        }
      }
      if (s > 0) matchedWords.push(word);
      else if (relatedBest > 0) relatedWords.push(word);
      s = Math.max(s, relatedBest);
      if (s > 0) {
        raw += s * wt(word);
        (ia.featureTerms.get(t) ?? []).forEach((f) => matchedFeatures.add(f));
      }
    }

    for (const phrase of ia.phrases) if (lower.includes(phrase)) raw += 4;
    if (platformHint && ia.app.platform === platformHint) raw *= 1.15;

    return { ia, raw, matchedWords, relatedWords, matchedFeatures: [...matchedFeatures] };
  });

  const bestRaw = Math.max(...scored.map((s) => s.raw), 0.0001);
  const results: MatchResult[] = scored
    .filter((s) => s.raw > 0)
    .map((s) => {
      // a word matched only through a related concept counts as half covered
      // Coverage weighted by rarity: covering "salon" matters more than covering "booking"
      const w = (x: string) => idf(stem(x)) * wt(x);
      const totalW = scoreWords.reduce((a, x) => a + w(x), 0) || 1;
      const covered = s.matchedWords.reduce((a, x) => a + w(x), 0) + s.relatedWords.reduce((a, x) => a + w(x), 0) * 0.5;
      const coverage = covered / totalW;
      const percent = Math.round(Math.min(98, 30 + 68 * (0.55 * coverage + 0.45 * (s.raw / bestRaw))));
      return {
        app: s.ia.app,
        percent,
        matchedWords: s.matchedWords,
        relatedWords: s.relatedWords,
        matchedFeatures: s.matchedFeatures.slice(0, 4),
      };
    })
    .sort((a, b) => b.percent - a.percent || a.app.name.localeCompare(b.app.name));

  return { results, suggestedAddons, suggestedName, platformHint, understood: unique };
}
