/**
 * The shape of one app in the catalog.
 *
 * Every app lives in its own folder: `catalog/<id>/app.json`.
 * Optional screenshots go in `catalog/<id>/screens/*.png|jpg|webp`.
 * See CATALOG_GUIDE.md for the full walkthrough.
 */

export type Platform = "mobile" | "web";

/** Visual style of the app: soft = calm pastel, bold = vibrant, glass = premium, editorial = flat newspaper */
export type Design = "soft" | "bold" | "glass" | "editorial";

export type FontId = "jakarta" | "inter" | "serif" | "rounded" | "grotesk" | "mono";

export interface AppTheme {
  /** Main brand colour, hex, e.g. "#6C5CE7" */
  primary: string;
  /** Secondary highlight colour, hex */
  accent: string;
  mode: "light" | "dark";
  font: FontId;
  /** Corner roundness in px, 0–28 */
  radius: number;
}

export interface Feature {
  /** kebab-case, unique inside this app */
  id: string;
  name: string;
  /** One emoji */
  icon: string;
  /** One sentence, what the user gets */
  description: string;
  /** true = part of the app's backbone; the user cannot switch it off */
  core?: boolean;
  /** Screen id this feature owns. Switching the feature off hides that screen. */
  screen?: string;
}

export interface Item {
  title: string;
  subtitle?: string;
  emoji?: string;
  /** Short right-aligned text: price, time, rating, status… */
  meta?: string;
  /** The main button on this item's detail screen ("Subscribe free", "Apply now"). Picked from the kit's category when left out. */
  action?: string;
  /** Screen id to open when tapped (a menu row), instead of a detail screen */
  link?: string;
  /** Long text for the detail screen. With "min read" in meta, it opens as an article: the first paragraph is the summary. Paragraphs are separated by a blank line. */
  body?: string;
  /** A photo (https URL): story cover, product shot. Shown instead of the emoji where there's room. */
  image?: string;
}

/** Fields every block can have */
interface BlockBase {
  /** Feature id. When that feature is switched off, the block is hidden. */
  feature?: string;
  /** Fill this block's items from a live news source when one is set up; the items written here are the offline fallback. */
  live?: LiveFeed;
}

export interface LiveFeed {
  /** Which news source: only karostartup.com today */
  source: "karostartup";
  feed: "latest" | "picks" | "featured" | "breaking" | "popular" | "shorts";
  /** Section slug on the site (fintech, d2c, saas, ai, markets, funding, startups, founders, policy, banking) */
  category?: string;
  limit?: number;
}

export type Block = BlockBase &
  (
    | { type: "header"; title: string; subtitle?: string; avatar?: string; /** brand logo image (https URL), shown above the title */ logo?: string }
    | { type: "search"; placeholder: string }
    | { type: "hero"; title: string; subtitle?: string; cta?: string; emoji?: string; image?: string; /** What the CTA's checkout lists as included (a membership's services) */ perks?: string[] }
    | { type: "chips"; items: string[] }
    | { type: "cards"; title?: string; layout?: "row" | "grid"; items: Item[] }
    | { type: "list"; title?: string; items: Item[] }
    | { type: "stats"; items: { label: string; value: string }[] }
    | { type: "progress"; label: string; value: number }
    | { type: "chart"; title?: string; kind?: "bar" | "line"; values: number[] }
    | { type: "calendar"; title?: string; slots: string[] }
    | { type: "map"; label: string }
    | { type: "chat"; messages: { from: "me" | "them"; text: string }[] }
    | { type: "form"; fields: string[]; submit: string }
    | { type: "profile"; name: string; subtitle?: string; emoji?: string }
    | { type: "banner"; text: string; emoji?: string }
    | { type: "button"; label: string }
    | { type: "table"; title?: string; columns: string[]; rows: string[][] }
    /* ---- rich, interactive blocks: what makes each app feel real ---- */
    /** Story circles; tap one to watch full-screen with progress bars */
    | { type: "stories"; items: { title: string; emoji: string; image?: string; subtitle?: string }[] }
    /** Social posts with double-tap to like and live counts */
    | { type: "feed"; posts: { author: string; avatar: string; time?: string; text: string; emoji?: string; likes: number; comments: number }[] }
    /** Vertical short videos: tap to play, swipe to the next, like with a heart burst */
    | { type: "reels"; items: { title: string; author: string; emoji: string; likes: string; image?: string }[] }
    /** Audio/video player with play/pause, moving progress, equaliser and up-next */
    | { type: "player"; title: string; subtitle?: string; emoji?: string; image?: string; duration: string; queue?: Item[] }
    /** One question; tapping an answer shows right/wrong and explains */
    | { type: "quiz"; question: string; options: string[]; answer: number; explain?: string }
    /** Flip cards (front/back), with next/again */
    | { type: "flashcards"; cards: { front: string; back: string }[] }
    /** Ring timer with start/pause. kind "breathe" animates a breathing circle */
    | { type: "timer"; label: string; seconds: number; kind?: "workout" | "focus" | "breathe" | "cook" }
    /** Live ticking countdown: flash sale ends, arrival, event starts */
    | { type: "countdown"; label: string; minutes: number; sub?: string }
    /** Live status tracker that advances on its own, with a moving icon and ETA */
    | { type: "tracker"; title?: string; steps: string[]; current: number; eta?: string; mover?: string }
    /** Seat / slot / table map: pick seats, see the total */
    | { type: "seats"; title?: string; rows: number; cols: number; taken?: number[]; price: number; unit?: string }
    /** Swipe deck: pass or like/apply/shortlist each card */
    | { type: "swipe"; title?: string; items: Item[]; left?: string; right?: string }
    /** Live poll: vote and watch the bars move */
    | { type: "poll"; question: string; options: string[]; votes?: number[] }
    /** Auto-rotating hero slides with dots */
    | { type: "auth"; mode: "signup" | "login" | "account"; title?: string; subtitle?: string; providers?: ("google" | "linkedin" | "x")[] }
    | { type: "carousel"; items: { title: string; subtitle?: string; emoji: string; tag?: string; image?: string }[] }
    /** Before/after slider */
    | { type: "compare"; label?: string; before: string; after: string; beforeEmoji?: string; afterEmoji?: string }
    /** QR code (ticket, pass, payment, check-in) */
    | { type: "qr"; label: string; code?: string; sub?: string }
    /** Streak with week dots; tap to check in today */
    | { type: "streak"; days: number; label?: string }
    /** Tickable checklist with progress */
    | { type: "checklist"; title?: string; items: string[]; done?: number[] }
    /** LIVE stream card: viewer count ticks, hearts float up */
    | { type: "live"; title: string; viewers: number; emoji: string; host?: string }
    /** AI answer that streams in; suggestion chips ask follow-ups */
    | { type: "ai"; prompt: string; answer: string; suggestions?: { q: string; a: string }[] }
    /** Voice recorder: waveform while recording, then a streaming transcript */
    | { type: "record"; label: string; transcript: string }
    /** Kanban board: move cards across columns with arrows */
    | { type: "kanban"; columns: { title: string; cards: string[] }[] }
    /** Numbers that count up and keep ticking live */
    | { type: "counter"; items: { label: string; value: number; prefix?: string; suffix?: string; live?: boolean }[] }
  );

export type BlockType = Block["type"];

export interface Screen {
  /** kebab-case, unique inside this app */
  id: string;
  name: string;
  /** One emoji, used in the tab bar */
  icon: string;
  /** Role id this screen belongs to. Leave out for the first (main) role. */
  role?: string;
  blocks: Block[];
}

/** One side of a multi-sided kit: Rider, Driver, Admin… */
export interface Role {
  /** kebab-case, unique inside this kit */
  id: string;
  name: string;
  /** One emoji */
  icon: string;
  /** One line: what this person does in the app */
  description: string;
  /** Frame used to preview this role. Defaults to the kit's platform. Admin panels are usually "web". */
  platform?: Platform;
}

export type Tier = "Starter" | "Growth" | "Pro" | "AI" | "Mobile Lite" | "Mobile Pro";

export interface Pricing {
  tier: Tier;
  /** One-time setup price in ₹ */
  oneTime: number;
  /** Monthly hosting in ₹ */
  monthly: number;
  /** One-time + 12 months of hosting, in ₹ */
  yearOne: number;
  /** Free trial length, e.g. "2 days" */
  trial: string;
}

export interface AppManifest {
  /** kebab-case, must equal the folder name */
  id: string;
  name: string;
  /** One short line, shown on cards */
  tagline: string;
  /** What makes this kit special, one line, e.g. "Live rider map with ETA countdown" */
  highlight?: string;
  /** 2–3 sentences */
  description: string;
  /** Pick from CATEGORIES in categories.ts (others are allowed) */
  category: string;
  platform: Platform;
  /** One emoji */
  icon: string;
  /** 5–12 short words used for matching ideas: "booking", "salon", "appointments" */
  tags: string[];
  /** Extra words people might type: synonyms, business types, use cases */
  keywords?: string[];
  /** Who it suits, 2–4 items: "Yoga studios", "Personal trainers" */
  idealFor: string[];
  /** Optional: worked out from the pricing tier when left out */
  complexity?: "starter" | "standard" | "advanced";
  /** The sides of the app. The first role is the main one; screens without a role belong to it. */
  roles?: Role[];
  /** Price, hosting, tier and trial */
  pricing?: Pricing;
  /** Where it runs: ["Android", "iOS", "Web admin"], ["Web", "Android"], ["WhatsApp"] */
  channels?: string[];
  /** Well-known apps it works like. Used only for matching ("an app like Swiggy"), never shown. */
  inspiredBy?: string[];
  /** e.g. "Launch in ~3 days" */
  launchTime?: string;
  theme: AppTheme;
  features: Feature[];
  /** Preview screens. The first screen of each role is that role's home. */
  screens: Screen[];
  /** Tech it is built with: ["Flutter", "Firebase"] */
  stack?: string[];
  /** Where the real source code lives, relative to the app-portal folder, e.g. "../equity_calc" */
  source?: string;
  /** Live demo. `url` is shown in an iframe. `webBuild` is a folder copied by `npm run sync-demos`. */
  demo?: { url?: string; webBuild?: string };
  /** Pinned first on the Kits page and shown on the home page (our own showcase apps) */
  featured?: boolean;
  /** The look the kit opens with (clients can change it). editorial: flat, newspaper-style, no emoji tiles */
  look?: { design?: Design };
  /** true for the starter examples that ship with the portal; delete them once your apps are in */
  sample?: boolean;
}

/** An app as the portal uses it, after loading */
export interface CatalogApp extends AppManifest {
  /** Image URLs found in catalog/<id>/screens/ */
  screenshots: string[];
}
