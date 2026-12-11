import { AnimatePresence, motion } from "motion/react";
import { DevConnectCard } from "../components/DevConnect";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATALOG } from "../catalog";
import { categoryIcon } from "../catalog/categories";
import { TIERS, rupees } from "../catalog/tiers";
import { DeviceThumb } from "../components/Device";
import { IdeaHelper } from "../components/IdeaHelper";
import { href, navigate } from "../lib/router";

const IDEAS = [
  "A cab booking app for my city with drivers and an admin panel",
  "Tiffin subscription for office workers in Pune, called DabbaGo",
  "WhatsApp store for my saree shop with UPI payments",
  "Temple app with live darshan, puja booking and donations",
  "GST billing and stock for my hardware shop",
  "An AI receptionist that answers calls for my clinic",
  "Turf booking for our football ground",
  "An app like Swiggy for restaurants in my town",
];

function useTypewriter(lines: string[], active: boolean) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!active) return;
    let line = 0;
    let i = 0;
    let deleting = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const full = lines[line];
      if (!deleting) {
        i++;
        setText(full.slice(0, i));
        if (i === full.length) {
          deleting = true;
          t = setTimeout(tick, 1800);
          return;
        }
        t = setTimeout(tick, 38);
      } else {
        i -= 2;
        setText(full.slice(0, Math.max(0, i)));
        if (i <= 0) {
          deleting = false;
          line = (line + 1) % lines.length;
          t = setTimeout(tick, 300);
          return;
        }
        t = setTimeout(tick, 16);
      }
    };
    t = setTimeout(tick, 400);
    return () => clearTimeout(t);
  }, [lines, active]);
  return text;
}

/** Speech-to-text with the browser's own recogniser (Chrome, Edge, Safari) */
type Rec = { lang: string; interimResults: boolean; continuous: boolean; onresult: (e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void; onend: () => void; onerror: (e: { error: string }) => void; start: () => void; stop: () => void };
function useVoice(onText: (t: string, final: boolean) => void) {
  const Ctor = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  const rec = useRef<Rec | null>(null);
  const start = () => {
    if (!Ctor) return setErr("Voice typing works in Chrome, Edge and Safari");
    setErr("");
    const r = new Ctor();
    r.lang = "en-IN";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      const res = Array.from(e.results);
      onText(res.map((x) => x[0].transcript).join(" "), res.every((x) => x.isFinal));
    };
    r.onerror = (e) => setErr(e.error === "not-allowed" ? "Allow the microphone to speak your idea" : "Didn't catch that, try again");
    r.onend = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  };
  const stop = () => rec.current?.stop();
  return { on, err, start, stop, supported: !!Ctor };
}

export function Home() {
  const [idea, setIdea] = useState("");
  const [helper, setHelper] = useState(false);
  const voice = useVoice((t) => setIdea(t));
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const placeholder = useTypewriter(IDEAS, !idea && !focused);

  const showcase = useMemo(() => {
    const pick = ["food-delivery-app", "ride-booking-app", "salon-at-home-app", "temple-devotional-app", "learning-app"];
    const chosen = pick.map((id) => CATALOG.find((a) => a.id === id)).filter((a): a is (typeof CATALOG)[number] => !!a);
    const fallback = CATALOG.filter((a) => a.platform === "mobile" && !chosen.includes(a));
    return [...chosen, ...fallback].slice(0, 3);
  }, []);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    CATALOG.forEach((a) => counts.set(a.category, (counts.get(a.category) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, []);

  const submit = (text = idea) => {
    const t = text.trim();
    if (!t) {
      ref.current?.focus();
      return;
    }
    navigate(`/match?idea=${encodeURIComponent(t)}`);
  };

  const surprise = () => {
    const app = CATALOG[Math.floor(Math.random() * CATALOG.length)];
    if (app) navigate(`/app/${app.id}`);
  };

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <motion.div className="eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <span className="eyebrow-dot" /> {CATALOG.length} ready-made kits · no code · no dragging
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
            Tell us your idea.
            <br />
            <span className="grad-text">Get a ready-made app.</span>
          </motion.h1>
          <motion.p className="lead" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            Describe it in your own words. We match it to one of our ready-made kits (customer app, staff app and admin
            panel included), then you make it yours by picking, tapping and typing. No dragging boxes around.
          </motion.p>

          <motion.div
            className={`idea-box ${focused ? "is-focused" : ""}`}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
          >
            <textarea
              ref={ref}
              value={idea}
              rows={2}
              placeholder={placeholder || "Describe your app idea…"}
              onChange={(e) => setIdea(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <div className="idea-actions">
              <button className={`mic ${voice.on ? "is-on" : ""}`} onClick={() => (voice.on ? voice.stop() : voice.start())} title="Speak your idea" aria-label="Speak your idea">
                {voice.on ? <span className="mic-wave"><i /><i /><i /></span> : "🎤"}
              </button>
              <span className="hint">{voice.err || (voice.on ? "Listening… speak your idea" : "Type, speak 🎤, or press Enter ↵")}</span>
              <button className="btn btn-ghost" onClick={surprise} title="Open a random app">
                🎲 Surprise me
              </button>
              <button className="btn btn-brand" onClick={() => submit()}>
                Find my app ✨
              </button>
            </div>
          </motion.div>

          <motion.button className="helper-cta" onClick={() => setHelper(true)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} whileHover={{ y: -2 }}>
            <span className="helper-emoji">🧭</span>
            <span>
              <b>Not sure how to describe it?</b>
              <small>Answer 3 quick taps and we'll write it for you</small>
            </span>
            <em>Start →</em>
          </motion.button>

          <AnimatePresence>{helper && <IdeaHelper onClose={() => setHelper(false)} onDone={(t) => { setHelper(false); submit(t); }} />}</AnimatePresence>

          <div className="idea-chips">
            <span className="muted small">Try:</span>
            {IDEAS.slice(0, 5).map((t, i) => (
              <motion.button
                key={t}
                className="chip"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 + i * 0.05 }}
                onClick={() => submit(t)}
              >
                {t}
              </motion.button>
            ))}
          </div>
        </div>

        <div className="hero-stage" aria-hidden>
          {showcase.map((app, i) => (
            <motion.div
              key={app.id}
              className={`stage-phone stage-${i}`}
              initial={{ opacity: 0, y: 40, rotate: 0 }}
              animate={{ opacity: 1, y: 0, rotate: [-8, 0, 8][i] }}
              transition={{ delay: 0.2 + i * 0.12, type: "spring", stiffness: 120, damping: 16 }}
            >
              <div className="float" style={{ animationDelay: `${i * 0.8}s` }}>
                <DeviceThumb app={app} scale={i === 1 ? 0.78 : 0.62} autoplay={i === 1} />
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {CATALOG.filter((a) => a.featured).map((app) => (
        <section key={app.id} className="section featured">
          <a href={href(`/app/${app.id}`)} className="featured-card" style={{ ["--fc" as string]: app.theme.primary }}>
            <div className="featured-text">
              <span className="featured-badge">★ Featured kit</span>
              <h2>
                <span className="app-icon sm">{app.icon}</span> {app.name}
              </h2>
              <p>{app.tagline}</p>
              {app.highlight && <p className="muted small">{app.highlight}</p>}
              <span className="btn btn-dark">Open {app.name} →</span>
            </div>
            <div className="featured-art">
              <DeviceThumb app={app} scale={0.6} />
            </div>
          </a>
        </section>
      ))}

      <section className="section">
        <DevConnectCard />
      </section>

      <section className="steps">
        {[
          ["💡", "Describe", "Write your idea like you'd text a friend. Hindi-English mix is fine."],
          ["🎯", "Pick a kit", "We score every kit against your idea and show why it fits, with the price up front."],
          ["🪄", "Remix it", "Pick a vibe, flip features on and off, tap any text to change it. Done."],
        ].map(([icon, title, body], i) => (
          <motion.div
            key={title}
            className="step-card"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.08 }}
          >
            <span className="step-num" aria-hidden="true">{i + 1}</span>
            <span className="step-icon">{icon}</span>
            <h3>{title}</h3>
            <p>{body}</p>
          </motion.div>
        ))}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Plans for every size</h2>
          <a href={href("/explore")} className="link">
            Compare all kits →
          </a>
        </div>
        <div className="tier-grid">
          {TIERS.map((t, i) => (
            <motion.a
              key={t.tier}
              href={href(`/explore?tier=${encodeURIComponent(t.tier)}`)}
              className="tier-card"
              style={{ borderTopColor: t.color }}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
              whileHover={{ y: -4 }}
            >
              <span className="tier-emoji" style={{ background: `${t.color}18` }}>
                {t.emoji}
              </span>
              <b style={{ color: t.color }}>{t.tier}</b>
              <span className="tier-price">{rupees(t.oneTime)}</span>
              <span className="muted small">+ {rupees(t.monthly)}/month hosting</span>
              <p className="small">{t.includes}</p>
              <span className="tier-foot">
                {t.kits} kits · {t.trial} free trial →
              </span>
            </motion.a>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Or browse by category</h2>
          <a href={href("/explore")} className="link">
            See all {CATALOG.length} kits →
          </a>
        </div>
        <div className="cat-grid">
          {categories.map(([cat, n], i) => (
            <motion.a
              key={cat}
              href={href(`/explore?cat=${encodeURIComponent(cat)}`)}
              className="cat-card"
              initial={{ opacity: 0, scale: 0.95 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.03 }}
              whileHover={{ y: -4 }}
            >
              <span className="cat-icon">{categoryIcon(cat)}</span>
              <span className="cat-name">{cat}</span>
              <span className="cat-count">
                {n} kit{n > 1 ? "s" : ""}
              </span>
            </motion.a>
          ))}
        </div>
      </section>
    </div>
  );
}
