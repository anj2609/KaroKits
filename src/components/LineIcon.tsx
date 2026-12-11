/**
 * Thin line icons for the editorial look: the tab bar and sidebar use these instead of emoji.
 * Keyed by the emoji a kit gives a screen; anything unknown falls back to a neutral dot.
 */
const P: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5M5.5 9v11h13V9M10 20v-6h4v6",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
  compass: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5 5-2z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7",
  news: "M4 5h13v14H6a2 2 0 0 1-2-2V5zM17 9h3v8a2 2 0 0 1-2 2M7.5 9h6M7.5 12.5h6M7.5 16h4",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4v3h-4z",
  mail: "M3.5 6h17v12h-17zM3.5 6.5 12 13l8.5-6.5",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  rocket: "M14 4c3-1 6-1 6-1s0 3-1 6l-6 6-4-4 5-7zM9 11l-4 1-2 3 4 1M13 15l-1 4-3 2-1-4M15.5 8.5h0",
  chat: "M4 5h16v11H9l-5 4V5z",
  chart: "M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3",
  bookmark: "M6 3h12v18l-6-4.5L6 21V3z",
  inbox: "M3.5 13 6 5h12l2.5 8v6h-17v-6zM3.5 13H9l1 2.5h4l1-2.5h5.5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  cart: "M3 4h2.5l2.2 11h10.6L20.5 7H6.5M9.5 20h0M17 20h0",
  heart: "M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3.5V7M16 3.5V7",
  grad: "M2.5 9 12 4.5 21.5 9 12 13.5 2.5 9zM6.5 11v4.5c3.5 2.5 7.5 2.5 11 0V11",
  vote: "M4 13h16v7H4zM8 13V5h8v8M10 9l1.5 1.5L14 8",
  flame: "M12 21c-3.9 0-6.5-2.6-6.5-6.2C5.5 10 10 8 10 3c3 2 8.5 5.5 8.5 11.8 0 3.6-2.6 6.2-6.5 6.2zM12 21c-1.7 0-2.8-1.2-2.8-2.8 0-2.2 2.8-3.5 2.8-5.7 1.5 1.2 2.8 2.8 2.8 5.2 0 2-1.1 3.3-2.8 3.3z",
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.3c2 .8 3.5 2.8 3.5 5.7",
  book: "M4 5.5C6.5 4 9.5 4 12 5.5v14c-2.5-1.5-5.5-1.5-8 0v-14zM12 5.5c2.5-1.5 5.5-1.5 8 0v14c-2.5-1.5-5.5-1.5-8 0",
  play: "M7 4.5v15l12-7.5-12-7.5z",
  pin: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  sparkle: "M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z",
  dot: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
};

const BY_EMOJI: Record<string, keyof typeof P> = {
  "🏠": "home", "🏡": "home", "⚡": "bolt", "🧭": "compass", "⭐": "star", "🌟": "star", "👤": "user", "🙂": "user",
  "📰": "news", "🗞️": "news", "🚨": "news", "🏆": "trophy", "✉️": "mail", "📧": "mail", "📬": "mail", "🎙️": "mic", "🎧": "mic",
  "🚀": "rocket", "💬": "chat", "📊": "chart", "📈": "chart", "🔖": "bookmark", "📥": "inbox", "🔍": "search", "🛒": "cart",
  "🛍️": "cart", "❤️": "heart", "♥️": "heart", "📅": "calendar", "🗓️": "calendar", "🎓": "grad", "🗳️": "vote", "🔥": "flame",
  "🔔": "bell", "⚙️": "gear", "👥": "people", "🧑‍🤝‍🧑": "people", "📖": "book", "📚": "book", "▶️": "play", "🎬": "play", "📍": "pin", "🗺️": "pin", "✨": "sparkle", "🤖": "sparkle", "🪄": "sparkle",
};

export function LineIcon({ emoji, size = 22 }: { emoji?: string; size?: number }) {
  const d = P[BY_EMOJI[emoji ?? ""] ?? "dot"];
  return (
    <svg className="line-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
