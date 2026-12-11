import { AnimatePresence, motion } from "motion/react";
import { Pic, hasPic } from "./Pic";
import { AuthBlock } from "./AuthBlock";
import { Glyph } from "./Glyph";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Block, Item } from "../catalog/types";
import { usePlay } from "./Play";

/** a stable hue per title, for cover art */
const hueOf = (t: string) => ({ "--h": [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17) }) as React.CSSProperties;

/**
 * Rich, interactive blocks that make each kit feel like a real app.
 * Anything that animates on its own only runs in the interactive preview,
 * never in gallery thumbnails.
 */

type Of<T extends Block["type"]> = Extract<Block, { type: T }>;

function useTick(ms: number, on: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms, on]);
  return n;
}

const fmt = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
};
const parseDur = (d: string) => {
  const p = d.split(":").map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : Number(d) || 180;
};
const inr = (n: number) => `₹${new Intl.NumberFormat("en-IN").format(n)}`;

/* ---------------- stories ---------------- */
function Stories({ b }: { b: Of<"stories"> }) {
  const play = usePlay();
  const [open, setOpen] = useState<number | null>(null);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const tick = useTick(60, open !== null);
  const progress = open !== null ? Math.min(100, ((tick * 60) / 3200) * 100) : 0;
  useEffect(() => {
    if (open === null || progress < 100) return;
    setSeen((s) => new Set(s).add(open));
    setOpen(open + 1 < b.items.length ? open + 1 : null);
  }, [progress, open, b.items.length]);
  useEffect(() => {
    if (open !== null) setSeen((s) => new Set(s).add(open));
  }, [open]);
  const cur = open !== null ? b.items[open] : null;
  return (
    <div className="rb-stories">
      <div className="rb-story-row">
        {b.items.map((it, i) => (
          <button key={i} className={`rb-story ${seen.has(i) ? "is-seen" : ""}`} onClick={() => play.interactive && setOpen(i)}>
            <span className="rb-story-ring">
              <span>{hasPic(it) ? <Pic src={it.image} /> : <Glyph e={it.emoji} />}</span>
            </span>
            <small>{it.title}</small>
          </button>
        ))}
      </div>
      <AnimatePresence>
        {cur && (
          <motion.div key={open} className="rb-story-view" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(open! + 1 < b.items.length ? open! + 1 : null)}>
            <div className="rb-story-bars">
              {b.items.map((_, i) => (
                <i key={i}>
                  <b style={{ width: i < open! ? "100%" : i === open ? `${progress}%` : "0%" }} />
                </i>
              ))}
            </div>
            {hasPic(cur) && <Pic src={cur.image} className="rb-story-bg" />}
            <button className="rb-x" onClick={(e) => { e.stopPropagation(); setOpen(null); }}>✕</button>
            {!hasPic(cur) && <motion.span className="rb-story-big" initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 12 }}>
              {cur.emoji}
            </motion.span>}
            <b>{cur.title}</b>
            <small>{cur.subtitle ?? "Tap for next"}</small>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------------- feed ---------------- */
function Post({ p }: { p: Of<"feed">["posts"][number] }) {
  const play = usePlay();
  const [liked, setLiked] = useState(false);
  const [burst, setBurst] = useState(0);
  const [saved, setSaved] = useState(false);
  const like = () => {
    if (!play.interactive) return;
    setLiked(true);
    setBurst((x) => x + 1);
  };
  return (
    <div className="rb-post">
      <div className="rb-post-head">
        <span className="rb-avatar">{p.avatar}</span>
        <div className="rb-grow">
          <b>{p.author}</b>
          {p.time && <small>{p.time}</small>}
        </div>
        <span className="rb-more">⋯</span>
      </div>
      <p>{p.text}</p>
      {p.emoji && (
        <div className="rb-post-media" onDoubleClick={like} title="Double-tap to like">
          <span><Glyph e={p.emoji} /></span>
          <AnimatePresence>
            {burst > 0 && (
              <motion.i key={burst} className="rb-heart-burst" initial={{ scale: 0, opacity: 1 }} animate={{ scale: 1.4, opacity: 0 }} transition={{ duration: 0.8 }}>
                ❤️
              </motion.i>
            )}
          </AnimatePresence>
        </div>
      )}
      <div className="rb-post-actions">
        <button onClick={() => (liked ? setLiked(false) : like())} className={liked ? "is-liked" : ""}>
          {liked ? "❤️" : "🤍"} {p.likes + (liked ? 1 : 0)}
        </button>
        <button onClick={() => play.flash("💬 Comments open in the full app")}>💬 {p.comments}</button>
        <button onClick={() => play.flash("📤 Shared to WhatsApp")}>📤</button>
        <button className="rb-push" onClick={() => setSaved(!saved)}>{saved ? "🔖" : "📑"}</button>
      </div>
    </div>
  );
}
function Feed({ b }: { b: Of<"feed"> }) {
  return (
    <div className="rb-feed">
      {b.posts.map((p, i) => (
        <Post key={i} p={p} />
      ))}
    </div>
  );
}

/* ---------------- reels ---------------- */
function Reels({ b }: { b: Of<"reels"> }) {
  const play = usePlay();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [liked, setLiked] = useState<Set<number>>(new Set());
  const tick = useTick(80, play.interactive && !paused);
  const [start, setStart] = useState(0);
  const prog = Math.min(100, ((tick - start) * 80) / 50);
  useEffect(() => {
    if (prog >= 100) {
      setI((x) => (x + 1) % b.items.length);
      setStart(tick);
    }
  }, [prog, tick, b.items.length]);
  const go = (d: number) => {
    setI((x) => (x + d + b.items.length) % b.items.length);
    setStart(tick);
  };
  const it = b.items[i];
  const hues = [260, 330, 20, 190, 140];
  return (
    <div className="rb-reel" style={{ background: `linear-gradient(160deg, hsl(${hues[i % 5]} 70% 45%), hsl(${(hues[i % 5] + 60) % 360} 70% 25%))`, ...hueOf(it.title) }} onClick={() => play.interactive && setPaused(!paused)}>
      {hasPic(it) && (
        <>
          {/* the whole photo, uncropped, on a blurred copy of itself that fills the tall frame */}
          <Pic key={`bl${i}`} src={it.image} className="rb-reel-blur" />
          <Pic key={`ph${i}`} src={it.image} alt={it.title} className="rb-reel-photo" />
        </>
      )}
      <AnimatePresence mode="wait">
        <motion.span key={i} className={`rb-reel-emoji${hasPic(it) ? " is-hidden" : ""}`} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }}>
          <Glyph e={it.emoji} stroke={1.25} />
        </motion.span>
      </AnimatePresence>
      {paused && <span className="rb-reel-pause">▶</span>}
      <div className="rb-reel-info">
        <b>@{it.author}</b>
        <span>{it.title}</span>
      </div>
      <div className="rb-reel-side" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => setLiked((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })}>
          <span className={`rb-ic${liked.has(i) ? " is-liked" : ""}`}><Glyph e="❤️" /></span>
          <small>{it.likes}</small>
        </button>
        <button onClick={() => play.flash("💬 128 comments")}><span className="rb-ic"><Glyph e="💬" /></span><small>128</small></button>
        <button onClick={() => go(-1)}><span className="rb-ic"><Glyph e="⬆️" /></span></button>
        <button onClick={() => go(1)}><span className="rb-ic"><Glyph e="⬇️" /></span></button>
      </div>
      <div className="rb-reel-bar"><i style={{ width: `${play.interactive ? prog : 35}%` }} /></div>
    </div>
  );
}

/* ---------------- player ---------------- */
function Player({ b }: { b: Of<"player"> }) {
  const play = usePlay();
  const tracks = useMemo(() => [{ title: b.title, subtitle: b.subtitle, emoji: b.emoji, image: b.image, meta: b.duration } as Item, ...(b.queue ?? [])], [b]);
  const [cur, setCur] = useState(0);
  const [on, setOn] = useState(false);
  const tick = useTick(1000, on && play.interactive);
  const [base, setBase] = useState(0);
  const total = parseDur(tracks[cur].meta?.match(/\d+:\d+/)?.[0] ?? b.duration);
  const pos = Math.min(total, tick - base + Math.round(total * 0.18));
  const pick = (i: number) => {
    setCur(i);
    setBase(tick);
    setOn(true);
  };
  return (
    <div className="rb-player">
      <div className="rb-player-top">
        {hasPic(tracks[cur]) ? (
          <span className="rb-art has-pic">
            <Pic key={cur} src={tracks[cur].image} />
          </span>
        ) : (
          <motion.span className="rb-art" animate={on ? { rotate: 360 } : { rotate: 0 }} transition={on ? { repeat: Infinity, duration: 8, ease: "linear" } : { duration: 0.3 }}>
            {tracks[cur].emoji ?? "🎵"}
          </motion.span>
        )}
        <div className="rb-grow">
          <b>{tracks[cur].title}</b>
          <small>{tracks[cur].subtitle}</small>
          <div className={`rb-eq ${on ? "is-on" : ""}`}>
            {Array.from({ length: 12 }).map((_, i) => (
              <i key={i} style={{ animationDelay: `${(i * 0.13) % 0.9}s` }} />
            ))}
          </div>
        </div>
      </div>
      <div className="rb-prog">
        <i style={{ width: `${(pos / total) * 100}%` }} />
      </div>
      <div className="rb-times">
        <span>{fmt(pos)}</span>
        <span>{fmt(total)}</span>
      </div>
      <div className="rb-controls">
        <button onClick={() => pick((cur - 1 + tracks.length) % tracks.length)}>⏮</button>
        <motion.button whileTap={{ scale: 0.9 }} className="rb-play" onClick={() => play.interactive && setOn(!on)}>
          {on ? "⏸" : "▶"}
        </motion.button>
        <button onClick={() => pick((cur + 1) % tracks.length)}>⏭</button>
      </div>
      {tracks.length > 1 && (
        <div className="rb-queue">
          <small>Up next</small>
          {tracks.map((t, i) =>
            i === cur ? null : (
              <button key={i} onClick={() => pick(i)}>
                {hasPic(t) ? <span className="rb-q-pic"><Pic src={t.image} /></span> : <span>{t.emoji ?? "🎵"}</span>}
                <span className="rb-grow">
                  <b>{t.title}</b>
                  {t.subtitle && <small>{t.subtitle}</small>}
                </span>
                <small>{t.meta}</small>
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- quiz ---------------- */
function Quiz({ b }: { b: Of<"quiz"> }) {
  const play = usePlay();
  const [pick, setPick] = useState<number | null>(null);
  const right = pick === b.answer;
  return (
    <div className="rb-quiz">
      <div className="rb-quiz-q">
        <small>Quick quiz</small>
        <b>{b.question}</b>
      </div>
      {b.options.map((o, i) => (
        <motion.button
          key={i}
          className={`rb-opt ${pick !== null && i === b.answer ? "is-right" : ""} ${pick === i && !right ? "is-wrong" : ""}`}
          animate={pick === i && !right ? { x: [0, -6, 6, -4, 4, 0] } : {}}
          onClick={() => {
            if (pick !== null || !play.interactive) return;
            setPick(i);
            play.flash(i === b.answer ? "🎉 Correct! +10 XP" : "Not quite. See the answer");
          }}
        >
          <span>{String.fromCharCode(65 + i)}</span>
          {o}
          {pick !== null && i === b.answer && <em>✓</em>}
        </motion.button>
      ))}
      {pick !== null && (
        <motion.div className="rb-explain" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          {right ? "✅ " : "💡 "}
          {b.explain ?? `The answer is ${b.options[b.answer]}.`}
          <button onClick={() => setPick(null)}>Try again</button>
        </motion.div>
      )}
    </div>
  );
}

/* ---------------- flashcards ---------------- */
function Flashcards({ b }: { b: Of<"flashcards"> }) {
  const play = usePlay();
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);
  const [known, setKnown] = useState(0);
  const c = b.cards[i % b.cards.length];
  const next = (k: boolean) => {
    if (k) setKnown((x) => x + 1);
    setFlip(false);
    setTimeout(() => setI((x) => x + 1), 150);
  };
  return (
    <div className="rb-flash">
      <div className="rb-flash-top">
        <small>
          Card {(i % b.cards.length) + 1}/{b.cards.length}
        </small>
        <small className="rb-ic-row"><Glyph e="✅" /> {known} known</small>
      </div>
      <div className="rb-card3d" onClick={() => play.interactive && setFlip(!flip)}>
        <motion.div className="rb-card-inner" animate={{ rotateY: flip ? 180 : 0 }} transition={{ duration: 0.45 }}>
          <div className="rb-face">
            <b>{c.front}</b>
            <small>Tap to flip</small>
          </div>
          <div className="rb-face rb-back">
            <b>{c.back}</b>
          </div>
        </motion.div>
      </div>
      <div className="rb-row2">
        <button className="rb-soft" onClick={() => next(false)}>
          <Glyph e="🔁" /> Again
        </button>
        <button className="rb-solid" onClick={() => next(true)}>
          <Glyph e="✅" /> Got it
        </button>
      </div>
    </div>
  );
}

/* ---------------- timer ---------------- */
function Timer({ b }: { b: Of<"timer"> }) {
  const play = usePlay();
  const [on, setOn] = useState(false);
  const [left, setLeft] = useState(b.seconds);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setLeft((l) => (l <= 1 ? (setOn(false), play.flash("⏰ Time's up! Great job"), b.seconds) : l - 1)), 1000);
    return () => clearInterval(t);
  }, [on, b.seconds, play]);
  const r = 46;
  const c = 2 * Math.PI * r;
  const breathe = b.kind === "breathe";
  const phase = Math.floor((b.seconds - left) / 4) % 2 === 0 ? "Breathe in" : "Breathe out";
  return (
    <div className="rb-timer">
      <div className="rb-ring">
        {breathe ? (
          <motion.span className="rb-breathe" animate={on ? { scale: [0.7, 1.08, 0.7] } : { scale: 0.85 }} transition={on ? { duration: 8, repeat: Infinity, ease: "easeInOut" } : {}} />
        ) : (
          <svg viewBox="0 0 110 110">
            <circle cx="55" cy="55" r={r} className="rb-ring-bg" />
            <circle cx="55" cy="55" r={r} className="rb-ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - left / b.seconds)} transform="rotate(-90 55 55)" />
          </svg>
        )}
        <div className="rb-ring-text">
          <b>{fmt(left)}</b>
          <small>{breathe && on ? phase : b.label}</small>
        </div>
      </div>
      <div className="rb-row2">
        <button className="rb-solid" onClick={() => play.interactive && setOn(!on)}>
          {on ? "⏸ Pause" : left < b.seconds ? "▶ Resume" : "▶ Start"}
        </button>
        <button className="rb-soft" onClick={() => { setOn(false); setLeft(b.seconds); }}>
          ↺ Reset
        </button>
      </div>
    </div>
  );
}

/* ---------------- countdown ---------------- */
function Countdown({ b }: { b: Of<"countdown"> }) {
  const play = usePlay();
  const end = useRef(Date.now() + b.minutes * 60000);
  useTick(1000, play.interactive);
  const left = Math.max(0, Math.round((end.current - Date.now()) / 1000));
  const parts = [Math.floor(left / 3600), Math.floor((left % 3600) / 60), left % 60];
  return (
    <div className="rb-countdown">
      <div>
        <b>{b.label}</b>
        {b.sub && <small>{b.sub}</small>}
      </div>
      <div className="rb-cd">
        {(parts[0] ? parts : parts.slice(1)).map((n, i) => (
          <span key={i}>
            <motion.b key={n} initial={{ y: -6, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }}>
              {String(n).padStart(2, "0")}
            </motion.b>
            <small>{(parts[0] ? ["hrs", "min", "sec"] : ["min", "sec"])[i]}</small>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------------- tracker ---------------- */
function Tracker({ b }: { b: Of<"tracker"> }) {
  const play = usePlay();
  const tick = useTick(5000, play.interactive);
  const cur = Math.min(b.steps.length - 1, b.current + tick);
  const done = cur === b.steps.length - 1;
  const etaMin = Number(b.eta?.match(/\d+/)?.[0] ?? 0);
  const eta = etaMin ? Math.max(0, etaMin - tick * Math.ceil(etaMin / (b.steps.length - b.current))) : 0;
  const pct = (cur / (b.steps.length - 1)) * 100;
  return (
    <div className="rb-tracker">
      <div className="rb-tr-head">
        <b>{b.title ?? "Live status"}</b>
        <span className={`rb-live-pill ${done ? "is-done" : ""}`}>{done ? "✓ Done" : etaMin ? `${eta} min` : "● Live"}</span>
      </div>
      <div className="rb-road">
        <i style={{ width: `${pct}%` }} />
        <motion.span className="rb-mover" animate={{ left: `${pct}%` }} transition={{ type: "spring", stiffness: 60, damping: 14 }}>
          <Glyph e={b.mover ?? "📦"} />
        </motion.span>
      </div>
      <div className="rb-steps">
        {b.steps.map((s, i) => (
          <div key={i} className={i < cur ? "is-done" : i === cur ? "is-now" : ""}>
            <i>{i < cur ? "✓" : ""}</i>
            <span>{s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- seats ---------------- */
function Seats({ b }: { b: Of<"seats"> }) {
  const play = usePlay();
  const [sel, setSel] = useState<number[]>([]);
  const taken = new Set(b.taken ?? []);
  const name = (i: number) => `${String.fromCharCode(65 + Math.floor(i / b.cols))}${(i % b.cols) + 1}`;
  const total = sel.length * b.price;
  return (
    <div className="rb-seats">
      {b.title && <b className="rb-seats-title">{b.title}</b>}
      <div className="rb-screen">{b.unit === "table" ? "ENTRANCE" : b.unit === "desk" ? "WINDOW SIDE" : "STAGE / SCREEN"}</div>
      <div className="rb-seat-grid" style={{ gridTemplateColumns: `repeat(${b.cols}, 1fr)` }}>
        {Array.from({ length: b.rows * b.cols }).map((_, i) => {
          const t = taken.has(i);
          const s = sel.includes(i);
          return (
            <button key={i} disabled={t} className={`${t ? "is-taken" : ""} ${s ? "is-sel" : ""}`} onClick={() => play.interactive && setSel(s ? sel.filter((x) => x !== i) : [...sel, i])} aria-label={name(i)}>
              {s ? "✓" : ""}
            </button>
          );
        })}
      </div>
      <div className="rb-legend">
        <span><i /> Free</span>
        <span><i className="is-sel" /> Yours</span>
        <span><i className="is-taken" /> Taken</span>
      </div>
      <button
        className="rb-solid rb-wide"
        disabled={!sel.length}
        onClick={() => play.act(`Book ${sel.length} ${b.unit ?? "seat"}${sel.length > 1 ? "s" : ""}`, { title: `${b.unit ? b.unit[0].toUpperCase() + b.unit.slice(1) : "Seat"}s ${sel.map(name).join(", ")}`, emoji: "💺", meta: inr(total) }, "seats")}
      >
        {sel.length ? `Book ${sel.map(name).join(", ")} · ${inr(total)}` : `Pick your ${b.unit ?? "seat"}s · ${inr(b.price)} each`}
      </button>
    </div>
  );
}

/* ---------------- swipe ---------------- */
function Swipe({ b }: { b: Of<"swipe"> }) {
  const play = usePlay();
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(0);
  const [kept, setKept] = useState(0);
  const it: Item | undefined = b.items[i];
  const decide = (d: number) => {
    if (!it) return;
    setDir(d);
    if (d > 0) {
      setKept((k) => k + 1);
      if (play.save) play.save(b.right ?? "Shortlist", it);
      else play.act(b.right ?? "Shortlist", it);
    }
    setTimeout(() => setI((x) => x + 1), 10);
  };
  return (
    <div className="rb-swipe">
      {b.title && <b className="rb-seats-title">{b.title}</b>}
      <div className="rb-deck">
        {b.items.slice(i + 1, i + 3).reverse().map((x, k) => (
          <div key={x.title} className="rb-swcard rb-under" style={{ transform: `scale(${0.92 + k * 0.04}) translateY(${(1 - k) * 10}px)` }} />
        ))}
        <AnimatePresence custom={dir}>
          {it ? (
            <motion.div
              key={i}
              className="rb-swcard"
              style={hueOf(it.title)}
              drag={play.interactive ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              onDragEnd={(_, info) => Math.abs(info.offset.x) > 80 && decide(info.offset.x > 0 ? 1 : -1)}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ x: dir * 300, rotate: dir * 20, opacity: 0 }}
              whileDrag={{ rotate: 4 }}
            >
              {hasPic(it) ? <span className="rb-sw-pic"><Pic src={it.image} /></span> : <span className="rb-sw-emoji"><Glyph e={it.emoji ?? "✨"} stroke={1.25} /></span>}
              <b>{it.title}</b>
              {it.subtitle && <small>{it.subtitle}</small>}
              {it.meta && <em>{it.meta}</em>}
            </motion.div>
          ) : (
            <div className="rb-swcard rb-done">
              <span className="rb-sw-emoji">🎉</span>
              <b>All caught up</b>
              <small>{kept} saved</small>
              <button className="rb-soft" onClick={() => { setI(0); setKept(0); }}>Start over</button>
            </div>
          )}
        </AnimatePresence>
      </div>
      {it && (
        <div className="rb-row2">
          <button className="rb-round" onClick={() => decide(-1)}>✕ {b.left ?? "Pass"}</button>
          <button className="rb-round rb-yes" onClick={() => decide(1)}>♥ {b.right ?? "Shortlist"}</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- poll ---------------- */
function Poll({ b }: { b: Of<"poll"> }) {
  const play = usePlay();
  const [vote, setVote] = useState<number | null>(null);
  const base = b.votes ?? b.options.map((_, i) => 12 + ((i * 17) % 23));
  const votes = base.map((v, i) => v + (vote === i ? 1 : 0));
  const total = votes.reduce((a, x) => a + x, 0);
  return (
    <div className="rb-poll">
      <b className="rb-poll-q"><span className="rb-poll-ic"><Glyph e="📊" /></span> {b.question}</b>
      {b.options.map((o, i) => {
        const pct = Math.round((votes[i] / total) * 100);
        return (
          <button key={i} className={`rb-poll-opt ${vote === i ? "is-mine" : ""}`} onClick={() => { if (!play.interactive || vote !== null) return; setVote(i); play.flash("🗳️ Vote counted"); }}>
            <motion.i initial={false} animate={{ width: vote !== null ? `${pct}%` : "0%" }} transition={{ duration: 0.6 }} />
            <span>{o}</span>
            {vote !== null && <em>{pct}%</em>}
          </button>
        );
      })}
      <small>{total} votes{vote === null ? " · tap to vote" : " · thanks for voting"}</small>
    </div>
  );
}

/* ---------------- carousel ---------------- */
/** Slide backgrounds vary by colour only — never filter the slide itself, or emoji (and faces) get recoloured */
// every variety stays between the brand colour and its readable side (--t-shade), so text never washes out
const SLIDE_BG = [
  "linear-gradient(120deg, var(--t-primary), var(--t-brand-end))",
  "linear-gradient(120deg, color-mix(in srgb, var(--t-primary) 80%, var(--t-shade, #000)), var(--t-primary))",
  "linear-gradient(120deg, var(--t-brand-end), color-mix(in srgb, var(--t-primary) 72%, var(--t-shade, #000)))",
  "linear-gradient(120deg, var(--t-primary), color-mix(in srgb, color-mix(in srgb, var(--t-primary) 60%, var(--t-accent)) 70%, var(--t-shade, #000)))",
];
function Carousel({ b }: { b: Of<"carousel"> }) {
  const play = usePlay();
  const tick = useTick(3500, play.interactive);
  const [pick, setPick] = useState<number | null>(null);
  const i = pick ?? tick % b.items.length;
  const it = b.items[i];
  return (
    <div className="rb-carousel">
      {/* fixed, clipped frame: the outgoing slide leaves fully before the next one lands, no overlap */}
      <div className="rb-track">
        <AnimatePresence initial={false}>
          <motion.div
            key={i}
            className={`rb-slide${hasPic(it) ? " has-pic" : ""}`}
            style={{ background: SLIDE_BG[i % SLIDE_BG.length], ...hueOf(it.title) }}
            initial={{ x: "100%" }}
            animate={{ x: "0%" }}
            exit={{ x: "-100%" }}
            transition={{ type: "tween", ease: [0.32, 0.72, 0, 1], duration: 0.45 }}
          >
            {hasPic(it) && <Pic src={it.image} className="rb-slide-bg" />}
            <div className="rb-grow">
              {it.tag && <span className="rb-tag">{it.tag}</span>}
              <b>{it.title}</b>
              {it.subtitle && <small>{it.subtitle}</small>}
            </div>
            {!hasPic(it) && <span className="rb-slide-emoji"><Glyph e={it.emoji} /></span>}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="rb-dots">
        {b.items.map((_, k) => (
          <button key={k} className={k === i ? "is-on" : ""} onClick={() => setPick(k)} aria-label={`Slide ${k + 1}`} />
        ))}
      </div>
    </div>
  );
}

/* ---------------- compare ---------------- */
function Compare({ b }: { b: Of<"compare"> }) {
  const [v, setV] = useState(50);
  return (
    <div className="rb-compare">
      {b.label && <b className="rb-seats-title">{b.label}</b>}
      <div className="rb-cmp">
        <div className="rb-cmp-side rb-before">
          <span>{b.beforeEmoji ?? "🌫️"}</span>
          <small>{b.before}</small>
        </div>
        <div className="rb-cmp-side rb-after" style={{ clipPath: `inset(0 0 0 ${v}%)` }}>
          <span>{b.afterEmoji ?? "✨"}</span>
          <small>{b.after}</small>
        </div>
        <i className="rb-cmp-line" style={{ left: `${v}%` }} />
        <input type="range" min={0} max={100} value={v} onChange={(e) => setV(Number(e.target.value))} aria-label="Before and after" />
      </div>
      <div className="rb-legend">
        <span>◀ Before</span>
        <span>After ▶</span>
      </div>
    </div>
  );
}

/* ---------------- qr ---------------- */
function Qr({ b }: { b: Of<"qr"> }) {
  const play = usePlay();
  const seed = (b.code ?? b.label).split("").reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const N = 21;
  const cells = useMemo(() => {
    let x = seed || 1;
    const out: boolean[] = [];
    for (let i = 0; i < N * N; i++) {
      x = (x * 1103515245 + 12345) >>> 0;
      out.push(((x >>> 16) & 1) === 1);
    }
    return out;
  }, [seed]);
  const finder = (r: number, c: number) => {
    for (const [fr, fc] of [[0, 0], [0, N - 7], [N - 7, 0]]) {
      if (r >= fr && r < fr + 7 && c >= fc && c < fc + 7) {
        const rr = r - fr, cc = c - fc;
        return rr === 0 || rr === 6 || cc === 0 || cc === 6 || (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4) ? 1 : 0;
      }
    }
    return -1;
  };
  return (
    <div className="rb-qr" onClick={() => play.interactive && play.flash("✅ Scanned · entry allowed")}>
      <div className="rb-qr-code">
        <svg viewBox={`0 0 ${N} ${N}`} shapeRendering="crispEdges">
          {cells.map((on, i) => {
            const r = Math.floor(i / N), c = i % N;
            const f = finder(r, c);
            return (f === 1 || (f === -1 && on)) && <rect key={i} x={c} y={r} width="1" height="1" />;
          })}
        </svg>
        {play.interactive && <i className="rb-scanline" />}
      </div>
      <div className="rb-grow">
        <b>{b.label}</b>
        {b.sub && <small>{b.sub}</small>}
        <code>{b.code ?? `KK-${(seed % 900000) + 100000}`}</code>
      </div>
    </div>
  );
}

/* ---------------- streak ---------------- */
function Streak({ b }: { b: Of<"streak"> }) {
  const play = usePlay();
  const [days, setDays] = useState(b.days);
  const [today, setToday] = useState(false);
  const dow = (new Date().getDay() + 6) % 7;
  return (
    <div className="rb-streak">
      <motion.span className="rb-flame" animate={today ? { scale: [1, 1.4, 1] } : {}}>🔥</motion.span>
      <div className="rb-grow">
        <b>{days}-day streak</b>
        <small>{b.label ?? "Keep it going!"}</small>
        <div className="rb-week">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i} className={i < dow || (i === dow && today) ? "is-on" : i === dow ? "is-today" : ""}>{d}</span>
          ))}
        </div>
      </div>
      <button className="rb-solid" disabled={today} onClick={() => { if (!play.interactive) return; setToday(true); setDays(days + 1); play.flash(`🔥 ${days + 1} days! Streak extended`); }}>
        {today ? "Done ✓" : "Check in"}
      </button>
    </div>
  );
}

/* ---------------- checklist ---------------- */
function Checklist({ b }: { b: Of<"checklist"> }) {
  const play = usePlay();
  const [done, setDone] = useState<Set<number>>(new Set(b.done ?? []));
  const pct = Math.round((done.size / b.items.length) * 100);
  return (
    <div className="rb-check">
      <div className="rb-tr-head">
        <b>{b.title ?? "Checklist"}</b>
        <small>{done.size}/{b.items.length}</small>
      </div>
      <div className="rb-prog"><i style={{ width: `${pct}%` }} /></div>
      {b.items.map((it, i) => (
        <button key={i} className={done.has(i) ? "is-done" : ""} onClick={() => {
          if (!play.interactive) return;
          const n = new Set(done);
          n.has(i) ? n.delete(i) : n.add(i);
          setDone(n);
          if (n.size === b.items.length) play.flash("🎉 All done!");
        }}>
          <i>{done.has(i) ? "✓" : ""}</i>
          <span>{it}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------------- live ---------------- */
function Live({ b }: { b: Of<"live"> }) {
  const play = usePlay();
  const tick = useTick(1400, play.interactive);
  const [hearts, setHearts] = useState<number[]>([]);
  const viewers = b.viewers + tick * 7 + (tick % 3) * 2;
  useEffect(() => {
    if (play.interactive && tick % 2 === 0) setHearts((h) => [...h.slice(-6), Date.now()]);
  }, [tick, play.interactive]);
  return (
    <div className="rb-live" onClick={() => play.interactive && setHearts((h) => [...h.slice(-6), Date.now()])}>
      <span className="rb-live-emoji"><Glyph e={b.emoji} /></span>
      <span className="rb-live-badge">● LIVE</span>
      <span className="rb-viewers">👁 {viewers.toLocaleString("en-IN")}</span>
      <div className="rb-live-info">
        <b>{b.title}</b>
        {b.host && <small>{b.host}</small>}
      </div>
      <div className="rb-hearts">
        <AnimatePresence>
          {hearts.map((h) => (
            <motion.i key={h} initial={{ y: 0, opacity: 1, x: 0 }} animate={{ y: -120, opacity: 0, x: (h % 40) - 20 }} transition={{ duration: 2 }} onAnimationComplete={() => setHearts((x) => x.filter((y) => y !== h))}>
              {["❤️", "🧡", "💛", "🙏", "👏"][h % 5]}
            </motion.i>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ---------------- ai ---------------- */
function Stream({ text, on }: { text: string; on: boolean }) {
  const [n, setN] = useState(on ? 0 : text.length);
  useEffect(() => {
    if (!on) return setN(text.length);
    setN(0);
    const t = setInterval(() => setN((x) => (x >= text.length ? (clearInterval(t), x) : x + 3)), 30);
    return () => clearInterval(t);
  }, [text, on]);
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <i className="rb-caret" />}
    </>
  );
}
function Ai({ b }: { b: Of<"ai"> }) {
  const play = usePlay();
  const [turns, setTurns] = useState([{ q: b.prompt, a: b.answer }]);
  const [text, setText] = useState("");
  const ask = (q: string, a?: string) => setTurns((t) => [...t, { q, a: a ?? `Here's what I found for “${q}”: ${b.answer}` }]);
  const unused = (b.suggestions ?? []).filter((s) => !turns.some((t) => t.q === s.q));
  return (
    <div className="rb-ai">
      {turns.map((t, i) => (
        <div key={i} className="rb-ai-turn">
          <div className="dv-bubble is-me">{t.q}</div>
          <div className="rb-ai-ans">
            <span className="rb-ai-icon">✨</span>
            <p>
              <Stream text={t.a} on={play.interactive && i === turns.length - 1} />
            </p>
          </div>
        </div>
      ))}
      {unused.length > 0 && (
        <div className="rb-ai-sugg">
          {unused.map((s) => (
            <button key={s.q} onClick={() => play.interactive && ask(s.q, s.a)}>{s.q}</button>
          ))}
        </div>
      )}
      {play.interactive && (
        <div className="dv-chat-input">
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { ask(text.trim()); setText(""); } }} placeholder="Ask anything…" />
          <button className="dv-send" onClick={() => { if (text.trim()) { ask(text.trim()); setText(""); } }}>➤</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- record ---------------- */
function Record({ b }: { b: Of<"record"> }) {
  const play = usePlay();
  const [state, setState] = useState<"idle" | "rec" | "done">("idle");
  const tick = useTick(1000, state === "rec");
  return (
    <div className="rb-record">
      <div className="rb-rec-top">
        <motion.button className={`rb-mic ${state === "rec" ? "is-rec" : ""}`} whileTap={{ scale: 0.9 }} onClick={() => play.interactive && setState(state === "rec" ? "done" : "rec")}>
          {state === "rec" ? "⏹" : "🎙️"}
        </motion.button>
        <div className="rb-grow">
          <b>{state === "rec" ? `Recording… ${fmt(tick)}` : state === "done" ? "Transcribed ✓" : b.label}</b>
          <div className={`rb-wave ${state === "rec" ? "is-on" : ""}`}>
            {Array.from({ length: 22 }).map((_, i) => (
              <i key={i} style={{ animationDelay: `${(i * 0.07) % 0.8}s`, height: `${20 + ((i * 37) % 60)}%` }} />
            ))}
          </div>
        </div>
      </div>
      {state === "done" && (
        <div className="rb-transcript">
          <small>Transcript</small>
          <p>
            <Stream text={b.transcript} on />
          </p>
        </div>
      )}
      {state === "idle" && <small className="rb-hint">Tap the mic, speak, tap again to stop</small>}
    </div>
  );
}

/* ---------------- kanban ---------------- */
function Kanban({ b }: { b: Of<"kanban"> }) {
  const play = usePlay();
  const [cols, setCols] = useState(b.columns.map((c) => [...c.cards]));
  const move = (ci: number, ki: number, d: number) => {
    const n = cols.map((c) => [...c]);
    const [card] = n[ci].splice(ki, 1);
    n[ci + d].unshift(card);
    setCols(n);
    play.flash(`Moved to ${b.columns[ci + d].title}`);
  };
  return (
    <div className="rb-kanban">
      {b.columns.map((c, ci) => (
        <div key={ci} className="rb-kcol">
          <b>
            {c.title} <small>{cols[ci].length}</small>
          </b>
          <AnimatePresence>
            {cols[ci].map((card, ki) => (
              <motion.div layout key={card} className="rb-kcard" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
                <span>{card}</span>
                <span className="rb-kmove">
                  <button disabled={ci === 0} onClick={() => move(ci, ki, -1)}>←</button>
                  <button disabled={ci === b.columns.length - 1} onClick={() => move(ci, ki, 1)}>→</button>
                </span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}

/* ---------------- counter ---------------- */
function Counter({ b }: { b: Of<"counter"> }) {
  const play = usePlay();
  const tick = useTick(2200, play.interactive);
  const [t0] = useState(Date.now());
  useTick(50, play.interactive && Date.now() - t0 < 1300);
  const grow = play.interactive ? Math.min(1, (Date.now() - t0) / 1200) : 1;
  return (
    <div className="rb-counter">
      {b.items.map((it, i) => {
        const v = Math.round(it.value * grow) + (it.live ? tick * (1 + ((i * 3) % 4)) : 0);
        return (
          <div key={i}>
            <b>
              {it.prefix}
              {v.toLocaleString("en-IN")}
              {it.suffix}
            </b>
            <small>
              {it.label}
              {it.live && play.interactive && <i className="rb-tickdot" />}
            </small>
          </div>
        );
      })}
    </div>
  );
}

export function RichBlock({ block }: { block: Block }) {
  switch (block.type) {
    case "stories": return <Stories b={block} />;
    case "feed": return <Feed b={block} />;
    case "reels": return <Reels b={block} />;
    case "player": return <Player b={block} />;
    case "quiz": return <Quiz b={block} />;
    case "flashcards": return <Flashcards b={block} />;
    case "timer": return <Timer b={block} />;
    case "countdown": return <Countdown b={block} />;
    case "tracker": return <Tracker b={block} />;
    case "seats": return <Seats b={block} />;
    case "swipe": return <Swipe b={block} />;
    case "poll": return <Poll b={block} />;
    case "carousel": return <Carousel b={block} />;
    case "auth": return <AuthBlock b={block} />;
    case "compare": return <Compare b={block} />;
    case "qr": return <Qr b={block} />;
    case "streak": return <Streak b={block} />;
    case "checklist": return <Checklist b={block} />;
    case "live": return <Live b={block} />;
    case "ai": return <Ai b={block} />;
    case "record": return <Record b={block} />;
    case "kanban": return <Kanban b={block} />;
    case "counter": return <Counter b={block} />;
    default: return null;
  }
}

export const RICH_TYPES = new Set(["stories", "feed", "reels", "player", "quiz", "flashcards", "timer", "countdown", "tracker", "seats", "swipe", "poll", "carousel", "compare", "qr", "streak", "checklist", "live", "ai", "record", "kanban", "counter"]);
