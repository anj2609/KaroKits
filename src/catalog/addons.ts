import { kitWorld } from "./categories";
import type { Feature, Screen } from "./types";

/**
 * Power-ups: features that can be added to ANY template in the Studio.
 * Ones with a `screenSpec` add a new screen to the preview when switched on.
 */
export interface Addon extends Feature {
  /** Words the Magic bar understands for this add-on */
  aliases: string[];
  screenSpec?: Screen;
}

export const ADDONS: Addon[] = [
  {
    id: "addon-login",
    name: "Sign-in & accounts",
    icon: "🔐",
    description: "Email, phone OTP and Google sign-in.",
    aliases: ["login", "sign in", "signin", "signup", "sign up", "auth", "accounts", "otp", "password"],
    screen: "addon-login",
    screenSpec: {
      id: "addon-login",
      name: "Sign in",
      icon: "🔐",
      blocks: [
        { type: "hero", title: "Welcome back", subtitle: "Sign in to continue", emoji: "👋" },
        { type: "form", fields: ["Phone or email", "Password"], submit: "Sign in" },
        { type: "button", label: "Continue with Google" },
      ],
    },
  },
  {
    id: "addon-payments",
    name: "Payments",
    icon: "💳",
    description: "UPI, cards and wallets with receipts.",
    aliases: ["payments", "payment", "pay", "checkout", "upi", "card", "stripe", "razorpay", "billing"],
    screen: "addon-checkout",
    screenSpec: {
      id: "addon-checkout",
      name: "Checkout",
      icon: "💳",
      blocks: [
        { type: "header", title: "Checkout", subtitle: "Secure payment" },
        {
          type: "list",
          items: [
            { title: "UPI", subtitle: "GPay, PhonePe, Paytm", emoji: "📲", meta: "Fastest" },
            { title: "Card", subtitle: "Visa, Mastercard, RuPay", emoji: "💳" },
            { title: "Wallet", subtitle: "Pay later", emoji: "👛" },
          ],
        },
        { type: "stats", items: [{ label: "Subtotal", value: "₹1,240" }, { label: "Total", value: "₹1,290" }] },
        { type: "button", label: "Pay ₹1,290" },
      ],
    },
  },
  {
    id: "addon-chat",
    name: "In-app chat",
    icon: "💬",
    description: "Real-time messages between users and your team.",
    aliases: ["chat", "messages", "messaging", "inbox", "dm", "support chat", "conversation"],
    screen: "addon-chat",
    screenSpec: {
      id: "addon-chat",
      name: "Chat",
      icon: "💬",
      blocks: [
        { type: "header", title: "Support", subtitle: "Usually replies in 2 min", avatar: "🧑‍💼" },
        {
          type: "chat",
          messages: [
            { from: "them", text: "Hi! How can we help today?" },
            { from: "me", text: "Can I change my booking time?" },
            { from: "them", text: "Of course, pick a new slot here 👇" },
          ],
        },
      ],
    },
  },
  {
    id: "addon-notifications",
    name: "Push notifications",
    icon: "🔔",
    description: "Reminders, offers and updates on the lock screen.",
    aliases: ["notifications", "notification", "push", "alerts", "reminders", "notify"],
    screen: "addon-alerts",
    screenSpec: {
      id: "addon-alerts",
      name: "Alerts",
      icon: "🔔",
      blocks: [
        { type: "header", title: "Notifications" },
        {
          type: "list",
          items: [
            { title: "Your order is on the way", subtitle: "2 min ago", emoji: "🚀" },
            { title: "New offer just for you", subtitle: "1 h ago", emoji: "🎉" },
            { title: "Reminder for tomorrow", subtitle: "Yesterday", emoji: "⏰" },
          ],
        },
      ],
    },
  },
  {
    id: "addon-reviews",
    name: "Ratings & reviews",
    icon: "⭐",
    description: "Stars and written reviews build trust.",
    aliases: ["reviews", "review", "ratings", "rating", "stars", "feedback", "testimonials"],
    screen: "addon-reviews",
    screenSpec: {
      id: "addon-reviews",
      name: "Reviews",
      icon: "⭐",
      blocks: [
        { type: "header", title: "Reviews", subtitle: "4.8 ★ from 1,204 people" },
        { type: "progress", label: "5 stars · 82%", value: 82 },
        {
          type: "list",
          items: [
            { title: "Loved it!", subtitle: "Super smooth, will be back", emoji: "😍", meta: "★★★★★" },
            { title: "Great service", subtitle: "Quick and friendly", emoji: "🙂", meta: "★★★★☆" },
          ],
        },
      ],
    },
  },
  {
    id: "addon-maps",
    name: "Maps & location",
    icon: "🗺️",
    description: "Show places nearby and live tracking.",
    aliases: ["map", "maps", "location", "gps", "nearby", "tracking", "directions"],
    screen: "addon-map",
    screenSpec: {
      id: "addon-map",
      name: "Map",
      icon: "🗺️",
      blocks: [
        { type: "search", placeholder: "Search this area" },
        { type: "map", label: "3 places near you" },
        { type: "list", items: [{ title: "Indiranagar", subtitle: "1.2 km away", emoji: "📍", meta: "Open" }] },
      ],
    },
  },
  {
    id: "addon-ai",
    name: "AI assistant",
    icon: "🤖",
    description: "A helpful assistant that answers questions in your app.",
    aliases: ["ai", "assistant", "chatbot", "bot", "gpt", "claude", "smart", "recommendations"],
    screen: "addon-ai",
    screenSpec: {
      id: "addon-ai",
      name: "Assistant",
      icon: "🤖",
      blocks: [
        { type: "header", title: "Ask anything", subtitle: "Your smart assistant", avatar: "🤖" },
        {
          type: "chat",
          messages: [
            { from: "me", text: "What do you recommend for me?" },
            { from: "them", text: "Based on your history, here are 3 picks you'll love ✨" },
          ],
        },
      ],
    },
  },
  {
    id: "addon-analytics",
    name: "Owner analytics",
    icon: "📊",
    description: "See users, revenue and growth at a glance.",
    aliases: ["analytics", "stats", "insights", "dashboard", "reports", "metrics", "admin"],
    screen: "addon-analytics",
    screenSpec: {
      id: "addon-analytics",
      name: "Insights",
      icon: "📊",
      blocks: [
        { type: "header", title: "This week", subtitle: "Owner view" },
        { type: "stats", items: [{ label: "Users", value: "1,284" }, { label: "Revenue", value: "₹2.4L" }, { label: "Growth", value: "+12%" }] },
        { type: "chart", title: "Daily active users", kind: "line", values: [120, 140, 135, 170, 190, 210, 260] },
      ],
    },
  },
  {
    id: "addon-referrals",
    name: "Refer & earn",
    icon: "🎁",
    description: "Users invite friends and both get a reward.",
    aliases: ["referral", "referrals", "refer", "invite", "rewards", "earn", "coupon"],
    screen: "addon-refer",
    screenSpec: {
      id: "addon-refer",
      name: "Refer",
      icon: "🎁",
      blocks: [
        { type: "hero", title: "Give ₹100, get ₹100", subtitle: "For every friend who joins", cta: "Share invite", emoji: "🎁" },
        { type: "stats", items: [{ label: "Invited", value: "6" }, { label: "Joined", value: "4" }, { label: "Earned", value: "₹400" }] },
      ],
    },
  },
  {
    id: "addon-languages",
    name: "Multiple languages",
    icon: "🌐",
    description: "Hindi, Tamil, Marathi and more, switchable anytime.",
    aliases: ["language", "languages", "multilingual", "hindi", "translation", "translate", "regional"],
  },
  {
    id: "addon-offline",
    name: "Works offline",
    icon: "📶",
    description: "Keeps working on patchy networks and syncs later.",
    aliases: ["offline", "no internet", "sync", "low network"],
  },
];

const addonById = new Map(ADDONS.map((a) => [a.id, a]));
export function getAddon(id: string): Addon | undefined {
  return addonById.get(id);
}

/** Sample support chats per kit world, so a food app doesn't ask about "booking time" */
const CHAT_SAMPLES: Record<string, [string, string, string]> = {
  "Food & hospitality": ["Hi! How can we help with your order?", "Can I add a drink to my order?", "Sure, added. Your rider brings it with the food 🥤"],
  Commerce: ["Hi! How can we help today?", "Is this available in a bigger size?", "Yes, L and XL are in stock. Want me to swap it? 👇"],
  "Mobility & delivery": ["Hi! How can we help with your trip?", "My driver is at the wrong gate", "We've shared your pin again. He'll be there in 2 min 📍"],
  Education: ["Hi! How can we help with your course?", "Can I get the recording of today's class?", "Yes, it's in your library now 🎥"],
  "Health & fitness": ["Hi! How can we help today?", "Can I move tomorrow's session to the evening?", "Done, you're booked for 6 pm 💪"],
  "Community & social": ["Hey! Welcome to the group 👋", "When is the next meetup?", "Saturday at 5. RSVP here 👇"],
  "Property & travel": ["Hi! How can we help with your stay?", "Can I check in early?", "Yes, your room will be ready from 11 am 🏡"],
  "Business operations": ["Hi! How can we help today?", "Can you resend last month's invoice?", "Sent to your email just now 🧾"],
};

/** A power-up's screen, worded for this kit */
export function addonScreen(addon: Addon, app: { name: string; category: string; tags?: string[] }): Screen | undefined {
  const spec = addon.screenSpec;
  if (!spec || addon.id !== "addon-chat") return spec;
  const sample = CHAT_SAMPLES[kitWorld(app)];
  if (!sample) return spec;
  return {
    ...spec,
    blocks: spec.blocks.map((b) =>
      b.type === "chat" ? { ...b, messages: [{ from: "them", text: sample[0] }, { from: "me", text: sample[1] }, { from: "them", text: sample[2] }] } : b,
    ),
  };
}
