import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { Pic, hasPic } from "./Pic";
import { AvatarGlyph, Glyph } from "./Glyph";
import { LangButton, LangRow } from "./LangSwitch";
import type { Block, Item } from "../catalog/types";
import { Tap, usePlay, isArticle } from "./Play";
import { RichBlock } from "./RichBlocks";
import { useLiveBlock } from "./liveFeed";
import { useLive, chatKey, type ChatMsg } from "../runtime/live";
import { useData } from "../engine/store";

/** Lets text inside the preview be tapped and edited in place (Studio → Words step) */
export interface EditState {
  editable: boolean;
  texts: Record<string, string>;
  onEdit?: (key: string, value: string) => void;
}

export const EditContext = createContext<EditState>({ editable: false, texts: {} });
const ScreenContext = createContext<{ screenId: string; index: number }>({ screenId: "", index: 0 });

function Txt({ field, value, className }: { field: string; value: string; className?: string }) {
  const { editable, texts, onEdit } = useContext(EditContext);
  const { screenId, index } = useContext(ScreenContext);
  const key = `${screenId}:${index}:${field}`;
  const shown = texts[key] ?? value;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(shown);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [editing]);

  if (!editable) return <span className={className}>{shown}</span>;

  if (editing) {
    const commit = () => {
      setEditing(false);
      const v = draft.trim();
      if (v && v !== shown) onEdit?.(key, v);
    };
    return (
      <input
        ref={ref}
        className={`dv-edit-input ${className ?? ""}`}
        value={draft}
        size={Math.max(4, draft.length)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  }

  return (
    <span
      className={`dv-editable ${texts[key] ? "is-changed" : ""} ${className ?? ""}`}
      title="Tap to edit"
      onClick={(e) => {
        e.stopPropagation();
        setDraft(shown);
        setEditing(true);
      }}
    >
      {shown}
    </span>
  );
}

function ItemRow({ item, i, base, onTap }: { item: Item; i: number; base: string; onTap: () => void }) {
  return (
    <Tap className={`dv-row${isArticle(item) ? " is-article" : ""}`} onTap={onTap}>
      {hasPic(item) ? (
        <div className="dv-row-img"><Pic src={item.image} /></div>
      ) : (
        item.emoji && <div className="dv-row-icon" style={hueOf(item.title)}><Glyph e={item.emoji} /></div>
      )}
      <div className="dv-row-text">
        <Txt field={`${base}.${i}.title`} value={item.title} className="dv-row-title" />
        {item.subtitle && <Txt field={`${base}.${i}.subtitle`} value={item.subtitle} className="dv-row-sub" />}
      </div>
      {item.meta && <Txt field={`${base}.${i}.meta`} value={item.meta} className="dv-row-meta" />}
      <span className="dv-chev">›</span>
    </Tap>
  );
}

/** Section heading with a "See all" link, like real apps */
function SectionTitle({ title, count }: { title: string; count: number }) {
  const play = usePlay();
  return (
    <div className="dv-sec-row">
      <Txt field="title" value={title} className="dv-section" />
      {count > 2 && (
        <span className="dv-seeall" onClick={() => play.interactive && play.flash(`Showing all ${count} in ${title}`)}>
          See all ›
        </span>
      )}
    </div>
  );
}

/** ♡ on a card: saved per app in the live store, so it survives reloads */
function FavHeart({ item }: { item: Item }) {
  const live = useLive();
  const play = usePlay();
  useData(live?.db ?? NOOP);
  if (!live || !play.interactive) return null;
  const favs = live.db.list("favs") as unknown as { id: string; title: string }[];
  const mine = favs.find((f) => f.title === item.title);
  return (
    <button
      className={`dv-fav ${mine ? "is-on" : ""}`}
      aria-label={mine ? "Remove from favourites" : "Save to favourites"}
      onClick={(e) => {
        e.stopPropagation();
        if (mine) {
          live.db.remove("favs", mine.id);
          play.flash("Removed from favourites");
        } else {
          live.db.insert("favs", { title: item.title, emoji: item.emoji ?? "", meta: item.meta ?? "" });
          play.flash(`❤️ Saved ${item.title}`);
        }
      }}
    >
      {mine ? "❤️" : "♡"}
    </button>
  );
}
const NOOP = { subscribe: () => () => {}, getVersion: () => 0 } as unknown as Parameters<typeof useData>[0];

/** Stable colour per item so tiles look like distinct photos, not one flat tint */
export const hueOf = (t: string) => ({ "--h": [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17) }) as React.CSSProperties;

const matches = (it: Item, q: string) => !q || `${it.title} ${it.subtitle ?? ""} ${it.meta ?? ""}`.toLowerCase().includes(q.toLowerCase());

function Chips({ items }: { items: string[] }) {
  const play = usePlay();
  const [on, setOn] = useState(0);
  return (
    <div className="dv-chips">
      {items.map((c, i) =>
        play.interactive ? (
          <button key={i} className={`dv-chip ${i === on ? "is-on" : ""}`} onClick={() => { setOn(i); play.flash(`Showing ${c}`); }}>
            <Txt field={`items.${i}`} value={c} />
          </button>
        ) : (
          <span key={i} className={`dv-chip ${i === 0 ? "is-on" : ""}`}>
            <Txt field={`items.${i}`} value={c} />
          </span>
        ),
      )}
    </div>
  );
}

function Calendar({ title, slots }: { title?: string; slots: string[] }) {
  const play = usePlay();
  const [day, setDay] = useState(3);
  const [slot, setSlot] = useState(1);
  const Btn = play.interactive ? "button" : "div";
  return (
    <div className="dv-calendar">
      {title && <Txt field="title" value={title} className="dv-section" />}
      <div className="dv-week">
        {DAYS.map((d, i) => (
          <Btn key={d} className={`dv-day ${i === day ? "is-on" : ""}`} onClick={() => setDay(i)}>
            <span>{d}</span>
            <b>{9 + i}</b>
          </Btn>
        ))}
      </div>
      <div className="dv-slots">
        {slots.map((s, i) => (
          <Btn key={i} className={`dv-slot ${i === slot ? "is-on" : ""} ${play.interactive && (i + day) % 5 === 4 ? "is-full" : ""}`} onClick={() => ((i + day) % 5 === 4 ? play.flash("That slot is taken") : (setSlot(i), play.flash(`${s} selected`)))}>
            {s}
          </Btn>
        ))}
      </div>
    </div>
  );
}

const REPLIES = ["Sure, done 👍", "Got it! Anything else?", "On it, give me a minute ⏳", "Thanks! We'll update you shortly 🙏", "Perfect, see you then 😊"];

function Chat({ messages }: { messages: { from: "me" | "them"; text: string }[] }) {
  const play = usePlay();
  const live = useLive();
  const { screenId, index } = useContext(ScreenContext);
  if (live && play.interactive) return <LiveChat messages={messages} k={chatKey(screenId, index)} />;
  return <LocalChat messages={messages} />;
}

/** Chat saved in the app's store: the other side of the kit sees the same thread */
function LiveChat({ messages, k }: { messages: { from: "me" | "them"; text: string }[]; k: string }) {
  const live = useLive()!;
  useData(live.db);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const saved = (live.db.list("chats") as ChatMsg[]).filter((m) => m.key === k);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    live.db.insert("chats", { key: k, from: "me", text: t, role: live.role });
    setText("");
    const othersActive = saved.some((m) => m.role !== live.role && m.role !== "__auto");
    if (!othersActive) {
      setTyping(true);
      setTimeout(() => {
        setTyping(false);
        live.db.insert("chats", { key: k, from: "them", text: REPLIES[(saved.length + t.length) % REPLIES.length], role: "__auto" });
      }, 1100);
    }
  };
  return (
    <div className="dv-chat">
      {messages.map((m, i) => (
        <div key={i} className={`dv-bubble ${m.from === "me" ? "is-me" : ""}`}>
          <Txt field={`messages.${i}.text`} value={m.text} />
        </div>
      ))}
      {saved.map((m) => (
        <div key={m.id} className={`dv-bubble pl-pop ${m.role === live.role ? "is-me" : ""}`}>{m.text}</div>
      ))}
      {typing && <div className="dv-bubble pl-typing"><i /><i /><i /></div>}
      <div className="dv-chat-input">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Type a message…" />
        <button className="dv-send" onClick={send} aria-label="Send">➤</button>
      </div>
    </div>
  );
}

function LocalChat({ messages }: { messages: { from: "me" | "them"; text: string }[] }) {
  const play = usePlay();
  const [extra, setExtra] = useState<{ from: "me" | "them"; text: string }[]>([]);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setExtra((x) => [...x, { from: "me", text: t }]);
    setText("");
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setExtra((x) => [...x, { from: "them", text: REPLIES[(x.length + t.length) % REPLIES.length] }]);
    }, 1100);
  };
  return (
    <div className="dv-chat">
      {messages.map((m, i) => (
        <div key={i} className={`dv-bubble ${m.from === "me" ? "is-me" : ""}`}>
          <Txt field={`messages.${i}.text`} value={m.text} />
        </div>
      ))}
      {extra.map((m, i) => (
        <div key={`x${i}`} className={`dv-bubble pl-pop ${m.from === "me" ? "is-me" : ""}`}>{m.text}</div>
      ))}
      {typing && <div className="dv-bubble pl-typing"><i /><i /><i /></div>}
      {play.interactive ? (
        <div className="dv-chat-input">
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Type a message…" />
          <button className="dv-send" onClick={send} aria-label="Send">➤</button>
        </div>
      ) : (
        <div className="dv-chat-input">
          <span>Type a message…</span>
          <span className="dv-send">➤</span>
        </div>
      )}
    </div>
  );
}

function Form({ fields, submit }: { fields: string[]; submit: string }) {
  const play = usePlay();
  const [vals, setVals] = useState<string[]>(() => fields.map(() => ""));
  return (
    <div className="dv-form">
      {fields.map((f, i) =>
        play.interactive ? (
          <input key={i} className="dv-field pl-input" placeholder={f} value={vals[i]} onChange={(e) => setVals(vals.map((v, j) => (j === i ? e.target.value : v)))} />
        ) : (
          <div key={i} className="dv-field">
            <Txt field={`fields.${i}`} value={f} />
          </div>
        ),
      )}
      <Tap className="dv-button" onTap={() => { const note = fields.map((f, i) => (vals[i] ? `${f}: ${vals[i]}` : "")).filter(Boolean).join(" · "); play.act(submit, undefined, note || undefined); setVals(fields.map(() => "")); }}>
        <Txt field="submit" value={submit} />
      </Tap>
    </div>
  );
}

function Chart({ values, kind }: { values: number[]; kind: "bar" | "line" }) {
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const w = 260;
  const h = 90;
  const max = Math.max(...values.map(Math.abs), 1);
  const min = Math.min(0, ...values);
  const range = max - min || 1;
  const y = (v: number) => h - 6 - ((v - min) / range) * (h - 14);
  if (kind === "line") {
    const step = w / Math.max(values.length - 1, 1);
    const pts = values.map((v, i) => `${i * step},${y(v)}`).join(" ");
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="dv-chart-svg" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--t-primary)" stopOpacity="0.35" />
            <stop offset="1" stopColor="var(--t-primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={`0,${h} ${pts} ${w},${h}`} fill={`url(#g${gid})`} />
        <polyline points={pts} fill="none" stroke="var(--t-primary)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    );
  }
  const bw = w / values.length;
  const zero = y(0);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="dv-chart-svg" preserveAspectRatio="none">
      {values.map((v, i) => {
        const top = Math.min(y(v), zero);
        const height = Math.max(2, Math.abs(zero - y(v)));
        return (
          <rect
            key={i}
            x={i * bw + bw * 0.18}
            y={top}
            width={bw * 0.64}
            height={height}
            rx={Math.min(6, bw * 0.2)}
            fill={v < 0 ? "var(--t-accent)" : "var(--t-primary)"}
            opacity={i === values.length - 1 ? 1 : 0.8}
          />
        );
      })}
    </svg>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function BlockBody({ block }: { block: Block }) {
  const play = usePlay();
  switch (block.type) {
    case "header":
      return (
        <div className="dv-header">
          <div>
            {block.logo && <Pic src={block.logo} alt={block.title} className="dv-logo" />}
            <Txt field="title" value={block.title} className={`dv-h1${block.logo ? " has-logo" : ""}`} />
            {block.subtitle && <Txt field="subtitle" value={block.subtitle} className="dv-sub" />}
          </div>
          <div className="dv-head-actions">
            <LangButton />
            {block.avatar && (
              <Tap className="dv-bell" onTap={() => play.act("Notifications")}>
                <Glyph e="🔔" always /><i>3</i>
              </Tap>
            )}
            {block.avatar && (
              <Tap className="dv-avatar" onTap={() => play.act("Profile")}>
                <AvatarGlyph e={block.avatar} />
              </Tap>
            )}
          </div>
        </div>
      );
    case "search":
      return (
        <div className="dv-search">
          <span><Glyph e="🔍" always /></span>
          {play.interactive ? (
            <input className="pl-search" value={play.query} onChange={(e) => play.setQuery(e.target.value)} placeholder={block.placeholder} />
          ) : (
            <Txt field="placeholder" value={block.placeholder} />
          )}
          {play.query && play.interactive && <button className="pl-clear" onClick={() => play.setQuery("")}>✕</button>}
        </div>
      );
    case "hero":
      return (
        <div className={`dv-hero${hasPic(block) ? " has-pic" : ""}`}>
          {hasPic(block) && <Pic src={block.image} className="dv-hero-bg" />}
          <div className="dv-hero-text">
            <Txt field="title" value={block.title} className="dv-hero-title" />
            {block.subtitle && <Txt field="subtitle" value={block.subtitle} className="dv-hero-sub" />}
            {block.cta && (
              <Tap className="dv-hero-cta" onTap={() => play.act(block.cta!)}>
                <Txt field="cta" value={block.cta} />
              </Tap>
            )}
          </div>
          {block.emoji && <div className="dv-hero-emoji"><Glyph e={block.emoji} /></div>}
        </div>
      );
    case "chips":
      return <Chips items={block.items} />;
    case "cards":
      return (
        <div>
          {block.title && <SectionTitle title={block.title} count={block.items.length} />}
          <div className={`${block.layout === "grid" ? "dv-grid" : "dv-scroller"}${block.items.length && block.items.every((x) => x.link) ? " dv-shortcuts" : ""}`}>
            {block.items.map((it, i) => !matches(it, play.query) ? null : (
              <Tap key={i} className="dv-card" onTap={() => (it.link && play.go ? play.go(it.link) : play.open({ kind: "item", item: it, section: block.title, siblings: block.items }))}>
                {hasPic(it) ? (
                  <div className="dv-card-art has-pic" style={hueOf(it.title)}><Pic src={it.image} /></div>
                ) : (
                  it.emoji && <div className="dv-card-art" style={hueOf(it.title)}><Glyph e={it.emoji} /></div>
                )}
                <FavHeart item={it} />
                <Txt field={`items.${i}.title`} value={it.title} className="dv-card-title" />
                {it.subtitle && <Txt field={`items.${i}.subtitle`} value={it.subtitle} className="dv-card-sub" />}
                {it.meta && <Txt field={`items.${i}.meta`} value={it.meta} className="dv-card-meta" />}
              </Tap>
            ))}
          </div>
        </div>
      );
    case "list":
      return (
        <div>
          {block.title && <SectionTitle title={block.title} count={block.items.length} />}
          <div className="dv-list">
            {block.items.map((it, i) =>
              matches(it, play.query) ? <ItemRow key={i} item={it} i={i} base="items" onTap={() => (it.link && play.go ? play.go(it.link) : play.open({ kind: "item", item: it, section: block.title, siblings: block.items }))} /> : null,
            )}
            {play.query && !block.items.some((it) => matches(it, play.query)) && <div className="dv-row dv-row-sub">No results for “{play.query}”</div>}
          </div>
        </div>
      );
    case "stats":
      return (
        <div className={`dv-stats n${Math.min(block.items.length, 4)}`} style={{ gridTemplateColumns: `repeat(${Math.min(block.items.length, 4)}, minmax(0, 1fr))` }}>
          {block.items.map((s, i) => (
            <Tap key={i} className="dv-stat" onTap={() => play.flash(`📊 ${s.label}: ${s.value}`)}>
              <Txt field={`items.${i}.value`} value={s.value} className={`dv-stat-value${String(s.value).length >= 7 ? " is-long" : ""}`} />
              <Txt field={`items.${i}.label`} value={s.label} className="dv-stat-label" />
            </Tap>
          ))}
        </div>
      );
    case "progress":
      return (
        <Tap className="dv-progress" onTap={() => play.flash(`🎯 ${block.value}% — keep going!`)}>
          <Txt field="label" value={block.label} className="dv-progress-label" />
          <div className="dv-progress-track">
            <div className="dv-progress-fill" style={{ width: `${Math.max(0, Math.min(100, block.value))}%` }} />
          </div>
        </Tap>
      );
    case "chart":
      return (
        <Tap className="dv-chart" onTap={() => play.flash(`📈 Peak ${Math.max(...block.values).toLocaleString("en-IN")} · latest ${block.values[block.values.length - 1].toLocaleString("en-IN")}`)}>
          {block.title && <Txt field="title" value={block.title} className="dv-section" />}
          <Chart values={block.values} kind={block.kind ?? "bar"} />
        </Tap>
      );
    case "calendar":
      return <Calendar title={block.title} slots={block.slots} />;
    case "map":
      return (
        <div className="dv-map">
          {/* one drawing: blocks, roads, route, pickup, drop and the moving vehicle share coordinates, so nothing collides */}
          <svg viewBox="0 0 260 130" preserveAspectRatio="xMidYMid slice">
            <rect width="260" height="130" fill="color-mix(in srgb, var(--t-soft) 70%, #f4f4f0)" />
            <rect x="96" y="82" width="84" height="44" rx="8" fill="#cfe9c8" opacity="0.8" />
            {[
              [12, 6, 60, 26], [12, 50, 60, 14], [96, 6, 84, 26], [96, 50, 84, 14], [200, 6, 54, 26], [200, 50, 54, 14], [200, 84, 54, 40],
            ].map(([x, y, w, h], k) => (
              <rect key={k} x={x} y={y} width={w} height={h} rx="5" fill="var(--t-card)" opacity="0.7" />
            ))}
            <path d="M-10 40 L 270 40" stroke="#fff" strokeWidth="9" />
            <path d="M-10 73 L 270 73" stroke="#fff" strokeWidth="7" />
            <path d="M84 -10 L 84 140" stroke="#fff" strokeWidth="8" />
            <path d="M190 -10 L 190 140" stroke="#fff" strokeWidth="7" />
            <path id="dv-route" d="M44 40 L 84 40 L 84 73 L 190 73 L 190 40 L 222 40" stroke="var(--t-primary)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <circle cx="44" cy="40" r="9" fill="var(--t-primary)" opacity="0.2" />
            <circle cx="44" cy="40" r="4.5" fill="#fff" stroke="var(--t-primary)" strokeWidth="3" />
            <text x="222" y="38" fontSize="18" textAnchor="middle">📍</text>
            {play.interactive && (
              <text fontSize="15" textAnchor="middle" dominantBaseline="central">
                🛵
                <animateMotion dur="7s" repeatCount="indefinite" rotate="0" keyPoints="0;0.94;0.94" keyTimes="0;0.85;1" calcMode="linear">
                  <mpath href="#dv-route" />
                </animateMotion>
              </text>
            )}
          </svg>
          <span className="dv-map-label">
            <Txt field="label" value={block.label} />
          </span>
        </div>
      );
    case "chat":
      return <Chat messages={block.messages} />;
    case "form":
      return <Form fields={block.fields} submit={block.submit} />;
    case "profile":
      return (
        <div className="dv-profile">
          <div className="dv-profile-avatar">{block.emoji ?? "🙂"}</div>
          <Txt field="name" value={block.name} className="dv-h1" />
          {block.subtitle && <Txt field="subtitle" value={block.subtitle} className="dv-sub" />}
          <LangRow />
        </div>
      );
    case "banner":
      return (
        <Tap className="dv-banner" onTap={() => play.flash(`${block.emoji ?? "✨"} ${block.text}`)}>
          {block.emoji && <span className="dv-banner-emoji"><Glyph e={block.emoji} /></span>}
          <Txt field="text" value={block.text} />
        </Tap>
      );
    case "button":
      return (
        <Tap className="dv-button" onTap={() => play.act(block.label)}>
          <Txt field="label" value={block.label} />
        </Tap>
      );
    case "table":
      return (
        <div>
        {block.title && <SectionTitle title={block.title} count={block.rows.length} />}
        <div className="dv-table-wrap">
          <table className="dv-table">
            <thead>
              <tr>
                {block.columns.map((c, i) => (
                  <th key={i}>
                    <Txt field={`columns.${i}`} value={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((r, ri) => (
                <tr key={ri} className={play.interactive ? "pl-tap" : undefined} onClick={() => play.interactive && play.open({ kind: "row", columns: block.columns, row: r })}>
                  {r.map((cell, ci) => (
                    <td key={ci}>
                      <Txt field={`rows.${ri}.${ci}`} value={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      );
    default:
      return <RichBlock block={block} />;
  }
}

export function BlockView({ block: written, index, screenId }: { block: Block; index: number; screenId: string }) {
  const block = useLiveBlock(written);
  return (
    <ScreenContext.Provider value={{ screenId, index }}>
      <div className={`dv-block dv-block-${block.type}`}>
        <BlockBody block={block} />
      </div>
    </ScreenContext.Provider>
  );
}
