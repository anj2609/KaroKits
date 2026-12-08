import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";

/**
 * For people who don't know how to describe an app: three taps instead of typing.
 * 1. pick your business, 2. pick what customers should do, 3. optional name and extras.
 * It writes the idea sentence and hands it to the matcher.
 */

const BUSINESSES: { id: string; emoji: string; label: string; noun: string; does: string[] }[] = [
  { id: "food", emoji: "🍛", label: "Restaurant / café", noun: "restaurant", does: ["order", "track", "loyalty", "reviews", "offers"] },
  { id: "tiffin", emoji: "🍱", label: "Tiffin / cloud kitchen", noun: "tiffin service", does: ["subscribe", "order", "track", "reminders"] },
  { id: "salon", emoji: "💇", label: "Salon / spa", noun: "salon", does: ["book", "pay", "reminders", "loyalty", "reviews"] },
  { id: "gym", emoji: "🏋️", label: "Gym / yoga studio", noun: "gym", does: ["book", "membership", "workouts", "streaks"] },
  { id: "clinic", emoji: "🩺", label: "Clinic / doctor", noun: "clinic", does: ["book", "reminders", "chat", "pay"] },
  { id: "shop", emoji: "🛍️", label: "Shop / boutique", noun: "shop", does: ["order", "pay", "offers", "track", "reviews"] },
  { id: "kirana", emoji: "🧺", label: "Kirana / grocery", noun: "grocery store", does: ["order", "track", "credit", "offers"] },
  { id: "tutor", emoji: "🎓", label: "Tuition / coaching", noun: "coaching class", does: ["classes", "quizzes", "fees", "reminders"] },
  { id: "events", emoji: "🎟️", label: "Events / shows", noun: "events business", does: ["tickets", "seats", "pay", "live"] },
  { id: "travel", emoji: "✈️", label: "Travel / tours", noun: "tour company", does: ["book", "pay", "chat", "reviews"] },
  { id: "property", emoji: "🏡", label: "Property / rentals", noun: "property business", does: ["listings", "visits", "chat"] },
  { id: "rides", emoji: "🛵", label: "Taxi / delivery", noun: "taxi and delivery service", does: ["rides", "track", "pay"] },
  { id: "temple", emoji: "🛕", label: "Temple / NGO", noun: "temple", does: ["live", "donations", "events", "book"] },
  { id: "team", emoji: "🧑‍💼", label: "Office / team", noun: "team", does: ["tasks", "attendance", "chat", "reports"] },
  { id: "creator", emoji: "🎬", label: "Creator / influencer", noun: "creator brand", does: ["videos", "membership", "shop", "community"] },
  { id: "pets", emoji: "🐾", label: "Pet care", noun: "pet care business", does: ["book", "reminders", "shop"] },
];

const ACTIONS: Record<string, { emoji: string; label: string; phrase: string }> = {
  order: { emoji: "🛒", label: "Order & pay", phrase: "order and pay online" },
  pay: { emoji: "💳", label: "Pay by UPI", phrase: "pay by UPI" },
  track: { emoji: "📍", label: "Track delivery", phrase: "track their order live" },
  book: { emoji: "📅", label: "Book a slot", phrase: "book appointments" },
  reminders: { emoji: "⏰", label: "Get reminders", phrase: "get reminders" },
  loyalty: { emoji: "🎁", label: "Loyalty points", phrase: "earn loyalty rewards" },
  reviews: { emoji: "⭐", label: "Leave reviews", phrase: "leave reviews" },
  offers: { emoji: "🏷️", label: "See offers", phrase: "see offers" },
  subscribe: { emoji: "🔁", label: "Subscribe", phrase: "subscribe to daily meals" },
  membership: { emoji: "🪪", label: "Buy membership", phrase: "buy memberships" },
  workouts: { emoji: "⏱️", label: "Workout timer", phrase: "follow workouts with a timer" },
  streaks: { emoji: "🔥", label: "Daily streaks", phrase: "keep a daily streak" },
  chat: { emoji: "💬", label: "Chat with us", phrase: "chat with us" },
  credit: { emoji: "📒", label: "Udhaar khata", phrase: "keep an udhaar khata" },
  classes: { emoji: "🧑‍🏫", label: "Live classes", phrase: "join live classes" },
  quizzes: { emoji: "❓", label: "Quizzes & tests", phrase: "take quizzes and test series" },
  fees: { emoji: "💰", label: "Pay fees", phrase: "pay fees" },
  tickets: { emoji: "🎫", label: "Buy tickets", phrase: "buy tickets" },
  seats: { emoji: "💺", label: "Pick seats", phrase: "pick seats on a seat map" },
  live: { emoji: "📡", label: "Watch live", phrase: "watch live streams" },
  listings: { emoji: "🏘️", label: "Browse listings", phrase: "browse property listings" },
  visits: { emoji: "🚪", label: "Book visits", phrase: "book site visits" },
  rides: { emoji: "🚕", label: "Book rides", phrase: "book rides" },
  donations: { emoji: "🙏", label: "Donate", phrase: "make donations" },
  events: { emoji: "🎉", label: "See events", phrase: "see upcoming events" },
  tasks: { emoji: "✅", label: "Task board", phrase: "manage tasks on a board" },
  attendance: { emoji: "🕘", label: "Attendance", phrase: "mark attendance" },
  reports: { emoji: "📊", label: "Reports", phrase: "see reports" },
  videos: { emoji: "🎞️", label: "Watch videos", phrase: "watch short videos" },
  shop: { emoji: "🛍️", label: "Shop products", phrase: "shop products" },
  community: { emoji: "🫶", label: "Community feed", phrase: "join a community feed" },
};

function listJoin(parts: string[]) {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function IdeaHelper({ onDone, onClose }: { onDone: (idea: string) => void; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [biz, setBiz] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [hindi, setHindi] = useState(false);

  const b = BUSINESSES.find((x) => x.id === biz);
  const suggestions = b ? b.does : Object.keys(ACTIONS).slice(0, 10);
  const all = useMemo(() => [...new Set([...suggestions, ...Object.keys(ACTIONS)])], [suggestions]);

  const idea = useMemo(() => {
    const noun = b?.noun ?? (other.trim() || "business");
    const acts = picked.map((p) => ACTIONS[p].phrase);
    let s = `An app for my ${noun}`;
    if (city.trim()) s += ` in ${city.trim()}`;
    if (name.trim()) s += `, called ${name.trim()},`;
    if (acts.length) s += ` where customers can ${listJoin(acts)}`;
    if (hindi) s += `, in Hindi and English`;
    return s;
  }, [b, other, picked, city, name, hindi]);

  const canNext = step === 0 ? !!biz || other.trim().length > 2 : step === 1 ? picked.length > 0 : true;

  // rendered on <body> so the site's sticky top bar can't sit on top of it
  return createPortal(
    <motion.div className="ih-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="ih" initial={{ y: 40, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 28 }} onClick={(e) => e.stopPropagation()}>
        <div className="ih-head">
          <div className="ih-dots">
            {[0, 1, 2].map((i) => (
              <i key={i} className={i <= step ? "is-on" : ""} />
            ))}
          </div>
          <button className="ih-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.2 }}>
            {step === 0 && (
              <>
                <h2>What kind of business do you have?</h2>
                <p className="muted">Tap one. No typing needed.</p>
                <div className="ih-grid">
                  {BUSINESSES.map((x) => (
                    <motion.button key={x.id} whileTap={{ scale: 0.94 }} className={`ih-card ${biz === x.id ? "is-on" : ""}`} onClick={() => { setBiz(x.id); setPicked(x.does.slice(0, 2)); }}>
                      <span>{x.emoji}</span>
                      {x.label}
                    </motion.button>
                  ))}
                </div>
                <input className="input ih-other" value={other} onChange={(e) => { setOther(e.target.value); setBiz(null); }} placeholder="Something else? Type it here, e.g. “bakery”" />
              </>
            )}
            {step === 1 && (
              <>
                <h2>What should your customers be able to do?</h2>
                <p className="muted">Pick as many as you like. We've ticked the usual ones.</p>
                <div className="ih-chips">
                  {all.map((k) => {
                    const a = ACTIONS[k];
                    const on = picked.includes(k);
                    return (
                      <motion.button key={k} whileTap={{ scale: 0.92 }} className={`ih-chip ${on ? "is-on" : ""} ${suggestions.includes(k) ? "is-sugg" : ""}`} onClick={() => setPicked(on ? picked.filter((x) => x !== k) : [...picked, k])}>
                        <span>{a.emoji}</span> {a.label} {on && "✓"}
                      </motion.button>
                    );
                  })}
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <h2>Almost done. Any details? (optional)</h2>
                <div className="ih-form">
                  <label>
                    App name
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. DabbaGo — or leave empty and we'll suggest one" />
                  </label>
                  <label>
                    Your city
                    <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Jaipur" />
                  </label>
                  <label className="ih-toggle">
                    <input type="checkbox" checked={hindi} onChange={(e) => setHindi(e.target.checked)} /> My customers also use Hindi
                  </label>
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="ih-preview">
          <small>Your idea, written for you</small>
          <p>“{idea}”</p>
        </div>

        <div className="ih-foot">
          {step > 0 ? (
            <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>
              ← Back
            </button>
          ) : (
            <span />
          )}
          {step < 2 ? (
            <button className="btn btn-dark" disabled={!canNext} onClick={() => setStep(step + 1)}>
              Next →
            </button>
          ) : (
            <button className="btn btn-brand btn-lg" onClick={() => onDone(idea)}>
              Show me my app ✨
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
