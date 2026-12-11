import { LineIcon } from "./LineIcon";
import { Pic, hasPic } from "./Pic";
import { Glyph } from "./Glyph";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { Item, Screen } from "../catalog/types";
import { accountOf, sessionOf } from "../runtime/account";
import { useLive } from "../runtime/live";

/**
 * Makes every kit preview a clickable prototype without hand-written flows:
 * tapping a row/card opens a generated detail screen, buttons go to the screen they
 * name ("View cart" → Cart) or show a success step, and the preview keeps a back stack.
 */

export type Detail =
  | { kind: "item"; item: Item; section?: string; siblings: Item[] }
  | { kind: "row"; title?: string; columns: string[]; row: string[] };

export interface PlayState {
  interactive: boolean;
  /** Search text typed on the current screen; lists and cards filter by it */
  query: string;
  setQuery: (q: string) => void;
  open: (d: Detail) => void;
  /** A button or CTA was tapped (item: the thing it acts on; note: form values) */
  act: (label: string, item?: Item, note?: string) => void;
  flash: (msg: string) => void;
  /** Save something without leaving the screen (swipe right, shortlist) */
  save?: (label: string, item: Item) => void;
  /** Go to another screen (menu rows with a link) */
  go?: (screenId: string) => void;
  /** Kit context for generating sensible labels */
  category: string;
  /** Main action for generated detail screens, taken from the kit's own screens */
  cta?: string;
}

export const PlayContext = createContext<PlayState>({
  interactive: false,
  query: "",
  setQuery: () => {},
  open: () => {},
  act: () => {},
  flash: () => {},
  category: "",
});

export const usePlay = () => useContext(PlayContext);

const STOP = new Set(["the", "a", "an", "to", "my", "your", "now", "view", "go", "open", "see", "all", "and", "for", "of", "with", "new", "get", "start", "&", "·"]);
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
const stem = (w: string) => w.replace(/(ing|es|s)$/, "");

/** The screen a label points at: "View cart" → Cart, "Track order" → Track */
export function screenForLabel(label: string, screens: Screen[], currentId?: string): Screen | undefined {
  const lw = words(label).map(stem);
  if (!lw.length) return;
  let best: { s: Screen; score: number } | undefined;
  for (const s of screens) {
    if (s.id === currentId) continue;
    const sw = [...words(s.name), ...words(s.id.replace(/-/g, " "))].map(stem);
    const score = lw.filter((w) => sw.includes(w)).length;
    if (score > 0 && (!best || score > best.score)) best = { s, score };
  }
  return best?.s;
}

const OUTCOMES: [RegExp, string, string][] = [
  [/\bpay|checkout|upi\b/i, "💳", "Payment successful"],
  [/\bplace order|order now|^order\b|reorder/i, "🧾", "Order placed"],
  [/\bbook|reserve|schedule/i, "📅", "Booked!"],
  [/\bconfirm/i, "✅", "Confirmed"],
  [/\bapply/i, "📨", "Application sent"],
  [/\bfollow/i, "🔔", "Following"],
  [/\bsend|share|invite/i, "📤", "Sent"],
  [/\bjoin|rsvp|register|enrol|enroll|sign up/i, "🎉", "You're in!"],
  [/\bsubscribe|upgrade|buy|purchase|unlock/i, "⭐", "Subscribed"],
  [/\bsave|update|edit/i, "💾", "Saved"],
  [/\bsubmit|post|publish|create|add/i, "✅", "Done"],
  [/\baccept|approve/i, "👍", "Accepted"],
  [/\bplay|watch|listen|start|begin|resume/i, "▶️", "Playing"],
  [/\bcall|chat|message|contact/i, "📞", "Connecting…"],
  [/\bdownload|export/i, "⬇️", "Downloaded"],
];

export function outcomeFor(label: string): { icon: string; title: string } {
  const hit = OUTCOMES.find(([re]) => re.test(label));
  return hit ? { icon: hit[1], title: hit[2] } : { icon: "✅", title: "Done" };
}

const ACTION = /^(add to|order|book|buy|apply|join|enrol|enroll|watch|play|listen|start|reserve|subscribe|rent|hire|request|schedule|shop)\b/i;
/** Short and generic: "Book now", "Add to cart", "Reserve my seat" — not "Book Mini" or "Add ₹500" */
const generic = (label: string) => {
  const w = label.trim().split(/\s+/);
  return w.length <= 3 && !/[\d₹]/.test(label) && w.slice(1).every((x) => x === x.toLowerCase());
};

/** The kit's own main action: a Cart screen means "Add to cart", otherwise its first generic action button */
export function kitCta(screens: Screen[]): string | undefined {
  if (screens.some((s) => /cart|bag|basket/i.test(s.name))) return "Add to cart";
  for (const s of screens)
    for (const b of s.blocks) {
      const label = b.type === "button" ? b.label : b.type === "hero" ? b.cta : b.type === "form" ? b.submit : undefined;
      if (label && ACTION.test(label.trim()) && generic(label)) return label.trim();
    }
  return undefined;
}

/** Main button label on a generated detail screen */
export function ctaFor(item: Item, category: string, kit?: string): string {
  if (item.action) return item.action;
  if (isArticle(item)) return "Sign up free to read";
  if (kit) return kit;
  const priced = /₹|\d/.test(item.meta ?? "");
  switch (category) {
    case "Commerce":
    case "Food & hospitality":
      return priced ? "Add to cart" : "Order now";
    case "Bookings & services":
    case "Health & fitness":
    case "Property & travel":
      return "Book now";
    case "Mobility & delivery":
      return "Book this";
    case "Media & events":
      return /₹/.test(item.meta ?? "") ? "Get tickets" : "▶ Play";
    case "Education":
      return "Start lesson";
    case "Jobs & hiring":
      return "Apply now";
    case "Community & social":
      return "Join";
    default:
      return priced ? "Buy now" : "Open";
  }
}

/* ---------- news and blog stories ---------- */

/** A story to read: it has "min read" in its meta */
export const isArticle = (item: Item) => READ_TIME.test(`${item.meta ?? ""} ${item.subtitle ?? ""}`);
const READ_TIME = /\b\d+\s*min(ute)?s? read\b/i;

function ArticleView({ item, section, siblings, onBack, onOpen, onAct, cta }: { item: Item; section?: string; siblings: Item[]; onBack: () => void; onOpen: (d: Detail) => void; onAct: (label: string, item?: Item, note?: string) => void; cta: string }) {
  const [saved, setSaved] = useState(false);
  const parts = (item.subtitle ?? "").split(" · ").filter((x) => !READ_TIME.test(x));
  const [kicker, when] = parts;
  const readTime = `${item.meta ?? ""} ${item.subtitle ?? ""}`.match(READ_TIME)?.[0];
  const paras = (item.body ?? "").split(/\n\s*\n/).filter(Boolean);
  const [summary, ...rest] = paras;
  const related = siblings.filter((s) => s.title !== item.title).slice(0, 3);
  // logged-in readers get the whole story; someone who already signed up is asked to log in, not sign up again
  const db = useLive()?.db;
  const reader = db ? sessionOf(db) : null;
  const gateCta = db && !reader && accountOf(db) ? "Log in to read" : cta;
  return (
    <div className="pl-detail pl-article">
      <BackBar title={section ?? kicker ?? "Story"} onBack={onBack} />
      <div className="pl-art-kicker">
        {kicker && <b>{kicker}</b>}
        {readTime && <span>· {readTime}</span>}
      </div>
      <motion.h2 className="pl-art-title" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        {item.title}
      </motion.h2>
      {hasPic(item) && (
        <div className="pl-art-pic">
          <Pic src={item.image} alt={item.title} />
        </div>
      )}
      <div className="pl-art-by">
        <span className="pl-art-avatar">{item.emoji ?? "📰"}</span>
        <div className="pl-grow">
          <b>Newsroom</b>
          {when && <small>{when}</small>}
        </div>
        <button className={`pl-heart ${saved ? "is-on" : ""}`} onClick={() => setSaved(!saved)} aria-label="Bookmark">
          <LineIcon emoji="🔖" size={17} />
        </button>
        <button className="pl-heart" onClick={() => onAct("Share", item)} aria-label="Share">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v6.5h14V13" /></svg>
        </button>
      </div>
      {summary && (
        <div className="pl-art-summary">
          <small>Summary</small>
          <p>{summary}</p>
        </div>
      )}
      {rest.slice(0, reader ? undefined : 1).map((p, i) => (
        <p key={i} className="pl-art-body">
          {p}
        </p>
      ))}
      {!reader && (
        <div className="pl-art-gate">
          <b>Free to read with an account.</b>
          <button className="dv-button pl-btn" onClick={() => onAct(gateCta, { ...item, meta: undefined })}>
            {gateCta}
          </button>
          <small>{gateCta === cta ? "No card required · 30-second signup · you'll come right back here" : "You already have an account on this device"}</small>
        </div>
      )}
      {related.length > 0 && (
        <>
          <div className="dv-section" style={{ marginTop: 10 }}>
            Related stories
          </div>
          <div className="dv-list">
            {related.map((s) => (
              <button key={s.title} className="dv-row pl-tap is-article" onClick={() => onOpen({ kind: "item", item: s, section, siblings })}>
                {hasPic(s) ? <div className="dv-row-img"><Pic src={s.image} /></div> : s.emoji && <div className="dv-row-icon"><Glyph e={s.emoji} /></div>}
                <div className="dv-row-text">
                  <div className="dv-row-title">{s.title}</div>
                  {s.subtitle && <div className="dv-row-sub">{s.subtitle}</div>}
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- generated detail screen ---------- */

export function DetailView({ detail, onBack, onOpen, onAct, category, kitAction }: { detail: Detail; onBack: () => void; onOpen: (d: Detail) => void; onAct: (label: string, item?: Item, note?: string) => void; category: string; kitAction?: string }) {
  const [qty, setQty] = useState(1);
  const [saved, setSaved] = useState(false);

  if (detail.kind === "row") {
    return (
      <div className="pl-detail">
        <BackBar title={detail.row[0]} onBack={onBack} />
        <div className="pl-kv">
          {detail.columns.map((c, i) => (
            <div key={c}>
              <span>{c}</span>
              <b>{detail.row[i]}</b>
            </div>
          ))}
        </div>
        <div className="pl-actions">
          <button className="dv-button pl-btn" onClick={() => onAct("Update", { title: detail.row[0], subtitle: detail.row.slice(1).join(" · "), emoji: "📝" })}>
            Edit
          </button>
          <button className="pl-ghost" onClick={() => onAct("Message")}>
            Message
          </button>
        </div>
      </div>
    );
  }

  const { item, section, siblings } = detail;
  if (isArticle(item)) return <ArticleView item={item} section={section} siblings={siblings} onBack={onBack} onOpen={onOpen} onAct={onAct} cta={ctaFor(item, category, kitAction)} />;
  const cta = ctaFor(item, category, kitAction);
  const priced = /₹/.test(item.meta ?? "");
  const showQty = priced && (cta === "Add to cart" || category === "Commerce" || category === "Food & hospitality");
  const more = siblings.filter((s) => s.title !== item.title).slice(0, 3);
  return (
    <div className="pl-detail">
      <BackBar title={section ?? item.title} onBack={onBack} />
      <motion.div className="pl-hero" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <span>{item.emoji ?? "✨"}</span>
      </motion.div>
      <div className="pl-title-row">
        <div className="pl-grow">
          <div className="dv-h1">{item.title}</div>
          {item.subtitle && <div className="dv-sub">{item.subtitle}</div>}
        </div>
        <button className={`pl-heart ${saved ? "is-on" : ""}`} onClick={() => setSaved(!saved)} aria-label="Save">
          {saved ? "♥" : "♡"}
        </button>
      </div>
      {item.meta && <div className="pl-meta">{item.meta}</div>}
      <div className="pl-facts">
        {category && <span className="pl-fact-cat">{category}</span>}
        {section && <span>{section}</span>}
        <span className="pl-fact-rating">⭐ 4.{(item.title.length % 4) + 5}</span>
      </div>
      {item.body ? (
        item.body.split(/\n\s*\n/).map((para, i) => (
          <p key={i} className="pl-copy">
            {para}
          </p>
        ))
      ) : (
        <p className="pl-copy">
          {item.subtitle ? `${item.subtitle}. ` : ""}
          Everything about {item.title.toLowerCase()} in one place. Tap below to continue, or go back to keep exploring.
        </p>
      )}
      <div className="pl-actions">
        {showQty && (
          <div className="pl-qty">
            <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <b>{qty}</b>
            <button onClick={() => setQty(qty + 1)}>+</button>
          </div>
        )}
        <button className="dv-button pl-btn" onClick={() => onAct(cta, item, showQty && qty > 1 ? `qty:${qty}` : undefined)}>
          {cta}
          {showQty && qty > 1 ? ` · ${qty}` : ""}
        </button>
      </div>
      {more.length > 0 && (
        <>
          <div className="dv-section" style={{ marginTop: 14 }}>
            More like this
          </div>
          <div className="dv-list">
            {more.map((s) => (
              <button key={s.title} className="dv-row pl-tap" onClick={() => onOpen({ kind: "item", item: s, section, siblings })}>
                {s.emoji && <div className="dv-row-icon"><Glyph e={s.emoji} /></div>}
                <div className="dv-row-text">
                  <span className="dv-row-title">{s.title}</span>
                  {s.subtitle && <span className="dv-row-sub">{s.subtitle}</span>}
                </div>
                {s.meta && <span className="dv-row-meta">{s.meta}</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function BackBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="pl-backbar">
      <button onClick={onBack} aria-label="Back">
        ‹
      </button>
      <span>{title}</span>
    </div>
  );
}

/* ---------- overlays ---------- */

export function SuccessSheet({ sheet, onClose, onNext }: { sheet: { icon: string; title: string; label: string; next?: string; live?: boolean } | null; onClose: () => void; onNext: () => void }) {
  return (
    <AnimatePresence>
      {sheet && (
        <motion.div className="pl-sheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div className="pl-sheet" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 420, damping: 36 }} onClick={(e) => e.stopPropagation()}>
            <motion.div className="pl-sheet-icon" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.1, type: "spring", stiffness: 300, damping: 12 }}>
              {sheet.icon}
            </motion.div>
            <div className="dv-h1">{sheet.title}</div>
            <div className="dv-sub">{sheet.live ? "Saved. The other side of the app can see it now: switch sides above to handle it." : `“${sheet.label}” worked.`}</div>
            <button className="dv-button pl-btn" onClick={sheet.next ? onNext : onClose}>
              {sheet.next ? `${sheet.live ? "See it in" : "Continue to"} ${sheet.next} →` : "Great"}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Flash({ msg }: { msg: string | null }) {
  return (
    <AnimatePresence>
      {msg && (
        <motion.div className="pl-flash" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
          {msg}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Wraps a tappable bit of a block; plain markup when the preview isn't interactive */
export function Tap({ onTap, className, children }: { onTap: () => void; className?: string; children: ReactNode }) {
  const { interactive } = usePlay();
  if (!interactive) return <div className={className}>{children}</div>;
  return (
    <motion.div className={`${className ?? ""} pl-tap`} whileTap={{ scale: 0.97 }} onClick={onTap} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onTap()}>
      {children}
    </motion.div>
  );
}
