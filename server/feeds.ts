/* Live stories for blocks with "live" (source "karostartup"), read from the same cloud database karostartup.com uses.
   Read-only: only published rows, through the site's public read key (the one its own pages use in
   every visitor's browser). Settings come from app-portal/.env, never from the catalog or the client:
     KS_DATA_URL=https://<project>.supabase.co
     KS_DATA_KEY=<the site's public read key>
   Results are cached for 3 minutes so the preview stays fast and the site isn't hammered. */

export interface FeedItem {
  emoji: string;
  title: string;
  subtitle: string;
  image?: string;
  body?: string;
  tag?: string;
  author?: string;
  likes?: string;
  meta?: string;
  url?: string;
}

const FEEDS = ["latest", "picks", "featured", "breaking", "popular", "shorts"] as const;
export type FeedName = (typeof FEEDS)[number];
const CACHE_MS = 3 * 60_000;
const cache = new Map<string, { at: number; items: FeedItem[] }>();
let lastError: string | null = null;
let lastOk: number | null = null;

const EMO: Record<string, string> = { markets: "📈", funding: "💰", startups: "🚀", ai: "🤖", fintech: "💳", banking: "🏦", policy: "🏛️", d2c: "🛍️", saas: "💻", founders: "🧑‍💼", "press-releases": "📰" };

function settings() {
  const url = (process.env.KS_DATA_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.KS_DATA_KEY ?? "").trim();
  // Only a Supabase project address: the key is never sent anywhere else.
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || key.length < 20) return null;
  return { url, key };
}

export function feedStatus() {
  return { configured: !!settings(), lastOk, lastError };
}

export const isFeed = (f: string): f is FeedName => (FEEDS as readonly string[]).includes(f);

const ARTICLE_COLS = "id,slug,title,kicker,summary,content,cover_image_url,cover_caption,published_at,read_time_minutes,view_count,categories(name,slug)";

function ago(iso?: string) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d ago`;
  if (s < 30 * 86400) return `${Math.round(s / (7 * 86400))}w ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Cloudinary covers get resized for phones; anything that isn't https is dropped. */
function img(u?: string | null) {
  if (!u || !/^https:\/\//.test(u)) return undefined;
  return u.replace(/(res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?!f_auto)/, "$1f_auto,q_auto,w_720,c_limit/");
}

/** Markdown to a few plain paragraphs for the in-app article view. */
function plain(md?: string | null, max = 4) {
  if (!md) return [];
  return md
    .replace(/<[^>]+>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/^#{1,6}\s+|^>\s?|^[-*+]\s+/gm, "").replace(/[*_`~]+/g, "").replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 40)
    .slice(0, max);
}

const k = (n?: number | null) => (!n ? "" : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n));

type Row = {
  title: string; summary?: string; content?: string; kicker?: string; cover_image_url?: string; cover_caption?: string;
  published_at?: string; read_time_minutes?: number; view_count?: number; slug?: string; categories?: { name?: string; slug?: string } | null;
};

function toItem(a: Row, feed: FeedName): FeedItem {
  const sec = a.categories?.name ?? "News";
  const mins = a.read_time_minutes ?? Math.max(2, Math.round((a.content ?? "").split(/\s+/).length / 220));
  const sub = feed === "popular" && a.view_count ? `${sec} · ${k(a.view_count)} views · ${mins} min read` : `${sec} · ${ago(a.published_at)} · ${mins} min read`;
  const paras = [a.summary, ...plain(a.content), a.cover_caption ? `Photo: ${a.cover_caption}` : ""].filter((p): p is string => !!p);
  return {
    emoji: EMO[a.categories?.slug ?? ""] ?? "📰",
    title: a.title,
    subtitle: sub,
    image: img(a.cover_image_url),
    body: paras.join("\n\n"),
    tag: sec,
    author: sec,
    likes: k(a.view_count) || undefined,
    url: a.slug ? `https://www.karostartup.com/article/${encodeURIComponent(a.slug)}` : undefined,
  };
}

async function rest<T>(path: string): Promise<T> {
  const s = settings();
  if (!s) throw new Error("not configured");
  const r = await fetch(`${s.url}/rest/v1/${path}`, { headers: { apikey: s.key, Authorization: `Bearer ${s.key}`, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`database said ${r.status}`);
  return (await r.json()) as T;
}

export async function readFeed(feed: FeedName, category: string | null, limit: number): Promise<FeedItem[]> {
  const n = Math.min(Math.max(limit || 8, 1), 30);
  const cat = category && /^[a-z0-9-]{2,40}$/.test(category) ? category : null;
  const key = `${feed}|${cat}|${n}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.items;
  try {
    let items: FeedItem[];
    if (feed === "shorts") {
      // Video Shorts the newsroom published, shown by their thumbnail; topped up with the latest stories
      const shorts = await rest<{ title: string; caption?: string; thumbnail_url?: string }[]>(
        `shorts?select=title,caption,thumbnail_url&is_published=eq.true&order=sort_order.asc,created_at.desc&limit=${n}`,
      ).catch(() => []);
      items = shorts.filter((s) => img(s.thumbnail_url)).map((s) => ({ emoji: "🎬", title: s.title, subtitle: s.caption ?? "", image: img(s.thumbnail_url), author: "Karostartup", likes: undefined }));
      if (items.length < n) items = items.concat((await readFeed("latest", cat, n - items.length + 2)).filter((x) => x.image).slice(0, n - items.length));
    } else {
      const q = new URLSearchParams({ select: ARTICLE_COLS.replace("categories(", cat ? "categories!inner(" : "categories("), status: "eq.published", limit: String(n) });
      q.set("order", feed === "popular" ? "view_count.desc.nullslast" : "published_at.desc");
      if (cat) q.set("categories.slug", `eq.${cat}`);
      if (feed === "picks") q.set("is_editors_choice", "eq.true");
      if (feed === "featured") q.set("is_featured", "eq.true");
      if (feed === "breaking") q.set("is_breaking", "eq.true");
      if (feed === "popular") q.set("published_at", `gte.${new Date(Date.now() - 7 * 86400_000).toISOString()}`);
      const rows = await rest<Row[]>(`articles?${q}`);
      items = rows.filter((r) => r.title).map((r) => toItem(r, feed));
    }
    cache.set(key, { at: Date.now(), items });
    lastOk = Date.now();
    lastError = null;
    return items;
  } catch (e) {
    lastError = (e as Error).message;
    if (hit) return hit.items; // stale is better than nothing
    throw e;
  }
}
