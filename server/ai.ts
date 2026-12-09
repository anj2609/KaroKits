import Anthropic from "@anthropic-ai/sdk";
import { deleteSecret, getSecret, putSecret } from "./vault.ts";

/**
 * "Ask for any change" in the Studio, answered by Claude. The portal sends the app as it is
 * now (screens, their words, features, look) and the request; Claude answers with a short
 * reply and a list of edits the portal applies with the same building blocks as the rest of
 * the Studio. The API key stays on this server, encrypted in the vault; it never reaches the browser.
 */

const MODEL = "claude-opus-5-5";
const SECRET = "anthropic-api-key";

export type AiSource = "vault" | "env" | "none";

export function aiSource(): AiSource {
  if (getSecret(SECRET)) return "vault";
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "env";
  return "none";
}

export function saveAiKey(key: string) {
  const k = key.trim();
  if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) throw new Error("That doesn't look like an Anthropic API key (it starts with sk-ant-)");
  putSecret(SECRET, k);
}
export const forgetAiKey = () => deleteSecret(SECRET);

function client() {
  const key = getSecret(SECRET);
  return key ? new Anthropic({ apiKey: key }) : new Anthropic();
}

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });
const str = { type: "string" };
const obj = (type: string, props: Record<string, unknown>) => ({
  type: "object",
  properties: { type: { const: type }, ...props },
  required: ["type", ...Object.keys(props)],
  additionalProperties: false,
});

/** Every edit the portal knows how to apply */
const SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string", description: "One or two friendly sentences to the app owner: what you changed, or what you couldn't and why." },
    actions: {
      type: "array",
      items: {
        anyOf: [
          obj("theme", {
            primary: nullable({ type: "string", description: "hex like #14B8A6" }),
            accent: nullable({ type: "string", description: "hex" }),
            mode: nullable({ enum: ["light", "dark"] }),
            font: nullable({ enum: ["jakarta", "inter", "serif", "rounded", "grotesk", "mono"] }),
            radius: nullable({ type: "integer", description: "corner roundness 0-28" }),
          }),
          obj("look", {
            design: nullable({ enum: ["soft", "bold", "glass", "editorial"] }),
            icons: nullable({ enum: ["tiles", "real", "brand"] }),
            iconSize: nullable({ enum: ["small", "normal", "large"] }),
            text: nullable({ enum: ["small", "normal", "large"] }),
            density: nullable({ enum: ["compact", "normal", "roomy"] }),
          }),
          obj("app", { name: nullable(str), tagline: nullable(str), icon: nullable({ type: "string", description: "one emoji" }) }),
          obj("text", { key: { type: "string", description: "a text key exactly as given in the app" }, value: str }),
          obj("screen", { screenId: str, name: nullable(str), icon: nullable({ type: "string", description: "one emoji" }), visible: nullable({ type: "boolean" }) }),
          obj("order", { screenIds: { type: "array", items: str, description: "screen ids in the new order; ids not listed keep their place after these" } }),
          obj("feature", { featureId: str, on: { type: "boolean" } }),
          obj("addon", { addonId: str, on: { type: "boolean" } }),
          obj("nav", { style: { enum: ["tabs", "drawer", "top"] } }),
          obj("remove_import", { screenId: str }),
          obj("find_screens", {
            need: { type: "string", description: "what the owner asked for, in a few words, e.g. 'a rewards screen'" },
            search: { type: "string", description: "keywords to search other templates' screens with, e.g. 'rewards loyalty points stamps'" },
          }),
        ],
      },
    },
  },
  required: ["reply", "actions"],
  additionalProperties: false,
};

const SYSTEM = `You edit a mobile app that a small-business owner is building in Karo Kits, a no-code app builder. They pick a template, then ask for changes in plain words. You get the app's current state as JSON and their request, and you answer with edits.

How the app is built, and so what you can change:
- theme: brand colour (primary), accent colour, light or dark mode, font, corner roundness.
- look: design style (soft = calm pastel, bold = vibrant, glass = premium, editorial = flat newspaper style with no emoji tiles, for news, finance and professional apps), icon style (tiles = flat pastel tiles, real = realistic 3D emoji with no tile, brand = icons on brand-colour tiles), icon size, text size, spacing (density).
- app: the app's name, tagline and emoji icon.
- text: every piece of wording on every screen has a key. Change wording only through these keys, using the exact key strings you were given. Keep the length close to the original so it fits the layout.
- screen: rename a screen, change its tab emoji, or show / hide it. Hidden screens are listed with hidden: true.
- order: reorder screens.
- feature: switch one of the template's features on or off. Core features can't be switched off. Switching a feature off also hides its screen and the parts of other screens that belong to it.
- addon: switch a power-up on or off (sign-in, payments, and so on). Some add a screen.
- nav: bottom tabs, side menu (drawer) or top tabs.
- remove_import: remove a screen that was borrowed from another template (ids start with "imp~").
- find_screens: when the owner wants something the app has no screen for (a rewards page, a quiz, a booking calendar, a map), search the other templates. The owner then sees matching screens as cards and picks one. You cannot invent new screens or new kinds of content, so this is how anything new gets added.

Rules:
- Do what was asked, completely, and nothing else. A request can need many edits: "make it feel like a luxury spa" means theme, look and a few headlines.
- Use only ids and keys that appear in the app JSON. Never make one up.
- Write wording the way the business would: short, warm, specific to what they sell, in the language the owner wrote in. No placeholder text.
- Colours are hex. Make sure text will stay readable: avoid very light primary colours in light mode.
- If something can't be done with these edits (real photos, logins to real systems, custom code, new layouts), say so plainly in the reply and do the closest thing you can, if there is one.
- If the request is unclear, make a sensible choice and mention it in the reply, rather than asking.
- The reply is shown in a small chat bubble: one or two short sentences, no lists, no markdown.`;

export interface PromptBody {
  ask?: string;
  app?: unknown;
  history?: { ask: string; reply: string }[];
}

export interface PromptAnswer {
  reply: string;
  actions: ({ type: string } & Record<string, unknown>)[];
}

export class AiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function askClaude(body: PromptBody): Promise<PromptAnswer> {
  const ask = (body.ask ?? "").trim().slice(0, 2000);
  if (!ask) throw new AiError(400, "Say what you'd like to change");
  if (!body.app || typeof body.app !== "object") throw new AiError(400, "The app is missing");

  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  // earlier turns, so "make it bigger" or "undo the colour" can refer back
  for (const h of (body.history ?? []).slice(-6)) {
    messages.push({ role: "user", content: h.ask.slice(0, 2000) });
    messages.push({ role: "assistant", content: h.reply.slice(0, 1000) || "Done." });
  }
  messages.push({
    role: "user",
    content: [
      { type: "text", text: `<app>\n${JSON.stringify(body.app)}\n</app>` },
      { type: "text", text: `Request: ${ask}` },
    ],
  });

  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await client().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // quick enough to feel like a chat; raise to "medium" for harder rewrites
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages,
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AiError(401, "Claude didn't accept the API key. Add a new key to use AI.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError(403, "This API key isn't allowed to use Claude.");
    if (e instanceof Anthropic.RateLimitError) throw new AiError(429, "Claude is busy right now. Try again in a moment.");
    if (e instanceof Anthropic.APIError) throw new AiError(502, `Claude couldn't answer (${e.status ?? "network"}).`);
    // no key anywhere: the SDK refuses before sending
    if (/api ?key|auth/i.test((e as Error).message)) throw new AiError(401, "Add an Anthropic API key to use AI.");
    throw e;
  }

  if (res.stop_reason === "refusal") return { reply: "I can't help with that one. Try asking for a different change.", actions: [] };
  if (res.stop_reason === "max_tokens") throw new AiError(502, "That was too big a change to do in one go. Try asking for part of it.");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try {
    const out = JSON.parse(text) as PromptAnswer;
    return { reply: String(out.reply ?? ""), actions: Array.isArray(out.actions) ? out.actions : [] };
  } catch {
    throw new AiError(502, "Claude's answer couldn't be read. Try again.");
  }
}

/* ------------------------------------------------------------------ */
/* Translating the app                                                 */
/* ------------------------------------------------------------------ */

const TRANSLATE_SYSTEM = `You translate the words of a small business's mobile app, made with Karo Kits, into another language. You get numbered English texts: button labels, headings, tab names, menu items, short descriptions, prompts and messages. Translate each one.

Rules:
- Write the way apps in that language really talk to customers: natural, short and friendly, not word for word. Buttons stay short enough to fit a button.
- Use the language's own script (Hindi in Devanagari, Tamil in Tamil script, and so on) unless the language is usually written otherwise.
- Keep exactly as they are: emoji, numbers, prices and currency (₹199), times, codes (SAVE10, fail@upi), email addresses, arrows and symbols (→ › · ▶), and placeholders like MM/YY.
- Keep brand names, app names and people's names as they are. Translate food and product names only when that language normally does (for example, keep "Paneer Tikka").
- Use words people actually say. Common English loanwords (app, online, order, UPI, OTP) can stay when that is what speakers use.
- A fragment ("Checkout ·", "No results for “") is translated as a fragment, keeping its punctuation at the same end.
- Return every number you were given, each exactly once.`;

const TRANSLATE_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { i: { type: "integer" }, t: { type: "string" } },
        required: ["i", "t"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

export interface TranslateBody {
  /** language name as the client chose it, e.g. "Hindi", "Bhojpuri" */
  language?: string;
  /** language code, e.g. "hi" */
  code?: string;
  texts?: string[];
  /** what the app is, to pick the right words ("a salon booking app called Glow") */
  context?: string;
}

/** Translate up to 150 short texts into one language; returns them in the same order */
export async function translateTexts(body: TranslateBody): Promise<{ texts: string[] }> {
  const language = (body.language ?? "").trim().slice(0, 60);
  const texts = (body.texts ?? []).map((t) => String(t).slice(0, 600));
  if (!language) throw new AiError(400, "Say which language");
  if (!texts.length) return { texts: [] };
  if (texts.length > 150) throw new AiError(400, "Send at most 150 texts at a time");

  let res: Anthropic.Beta.BetaMessage;
  try {
    // streamed: a long list can take a while, and streaming keeps the connection alive
    res = await client()
      .beta.messages.stream({
        model: MODEL,
        max_tokens: 32000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: TRANSLATE_SCHEMA } },
        system: [{ type: "text", text: TRANSLATE_SYSTEM, cache_control: { type: "ephemeral" } }],
        messages: [
          {
            role: "user",
            content: `Translate into ${language}${body.code ? ` (${body.code})` : ""}.${body.context ? `\nThe app: ${body.context.slice(0, 300)}` : ""}\n\n${texts.map((t, i) => `${i}. ${JSON.stringify(t)}`).join("\n")}`,
          },
        ],
      })
      .finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AiError(401, "Claude didn't accept the API key. Add a new key to translate.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError(403, "This API key isn't allowed to use Claude.");
    if (e instanceof Anthropic.RateLimitError) throw new AiError(429, "Claude is busy right now. Try again in a moment.");
    if (e instanceof Anthropic.APIError) throw new AiError(502, `Claude couldn't translate (${e.status ?? "network"}).`);
    if (/api ?key|auth/i.test((e as Error).message)) throw new AiError(401, "Connect Claude (add an Anthropic API key) to translate automatically.");
    throw e;
  }
  if (res.stop_reason === "refusal") throw new AiError(422, "Claude declined to translate this text.");
  if (res.stop_reason === "max_tokens") throw new AiError(502, "That was too much to translate at once. Try again.");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let items: { i: number; t: string }[];
  try {
    items = (JSON.parse(text) as { items: { i: number; t: string }[] }).items;
  } catch {
    throw new AiError(502, "Claude's translation couldn't be read. Try again.");
  }
  // anything missing stays in English rather than shifting the rest
  const out = texts.slice();
  for (const it of items) if (Number.isInteger(it.i) && it.i >= 0 && it.i < out.length && typeof it.t === "string" && it.t.trim()) out[it.i] = it.t;
  return { texts: out };
}
