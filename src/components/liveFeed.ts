import { useEffect, useState } from "react";
import type { Block, Item, LiveFeed } from "../catalog/types";

/* Live stories from the publishing server (server/feeds.ts). Until they arrive, or if the server or the
   news source isn't available, the block keeps the stories written in the kit. */
type FeedItem = Item & { tag?: string; author?: string; likes?: string };
const memo = new Map<string, Promise<FeedItem[] | null>>();

let ready: Promise<boolean> | null = null;
/** One check per page load: only ask for stories when the server has a live source set up. */
function sourceReady(source: string) {
  ready ??= fetch(`/api/feeds/${source}/status`, { headers: { "X-Karo-Kits": "1" } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { configured?: boolean } | null) => !!j?.configured)
    .catch(() => false);
  return ready;
}

async function load(f: LiveFeed, limit: number): Promise<FeedItem[] | null> {
  if (!(await sourceReady(f.source))) return null;
  const q = new URLSearchParams({ limit: String(f.limit ?? limit) });
  if (f.category) q.set("category", f.category);
  const url = `/api/feeds/${f.source}/${f.feed}?${q}`;
  if (!memo.has(url)) {
    const p = fetch(url, { headers: { "X-Karo-Kits": "1" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { items?: FeedItem[] } | null) => (j?.items?.length ? j.items : null))
      .catch(() => null);
    memo.set(url, p);
    setTimeout(() => memo.delete(url), 3 * 60_000); // refresh with the server's cache
  }
  return memo.get(url)!;
}

const KINDS = new Set(["list", "cards", "swipe", "carousel", "reels"]);

/** The block with its story items replaced by live ones (menu rows with a "link" are kept at the end). */
export function useLiveBlock(block: Block): Block {
  const f = block.live;
  const items = (block as { items?: Item[] }).items;
  const stories = items?.filter((i) => !i.link) ?? [];
  const [live, setLive] = useState<FeedItem[] | null>(null);
  useEffect(() => {
    if (!f || !KINDS.has(block.type)) return;
    let on = true;
    load(f, Math.max(stories.length, 3)).then((x) => on && setLive(x));
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f?.source, f?.feed, f?.category, f?.limit, block.type]);
  if (!f || !live || !items) return block;
  const keep = items.filter((i) => i.link);
  const shaped =
    block.type === "reels"
      ? live.map((x) => ({ title: x.title, author: x.author ?? x.tag ?? "News", emoji: x.emoji ?? "📰", likes: x.likes ?? "", image: x.image }))
      : block.type === "carousel"
        ? live.map((x) => ({ title: x.title, subtitle: x.subtitle, emoji: x.emoji ?? "📰", tag: x.tag, image: x.image }))
        : live.map(({ emoji, title, subtitle, image, body }) => ({ emoji, title, subtitle, image, body }));
  return { ...block, items: [...shaped, ...keep] } as Block;
}
