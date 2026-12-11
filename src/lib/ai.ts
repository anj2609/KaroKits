import type { AppTheme, CatalogApp, FontId } from "../catalog/types";
import { designOf } from "../components/Device";
import { ALL_ADDONS, allScreens, importId, withAddons, withImport, type Look, type NavStyle, type Project } from "./project";
import { templateScreensFor, textLeaves, type PickGroup } from "./prompt";
import { call } from "./publishApi";

/**
 * "Ask for any change", answered by Claude through the local server (server/ai.ts).
 * The browser sends the app as it is now and gets back a reply plus edits, which are
 * applied here with the same building blocks the rest of the Studio uses. The API key
 * lives on the server only.
 */

export type AiSource = "vault" | "env" | "cli" | "none";

export const aiApi = {
  status: () => call<{ source: AiSource }>("GET", "/ai"),
  saveKey: (key: string) => call<{ source: AiSource }>("POST", "/ai/key", { key }),
  forgetKey: () => call<{ source: AiSource }>("DELETE", "/ai/key"),
  ask: (body: { ask: string; app: unknown; history: { ask: string; reply: string }[] }) => call<AiAnswer>("POST", "/prompt", body),
  translate: (body: { language: string; code: string; texts: string[]; context?: string }) => call<{ texts: string[] }>("POST", "/translate", body),
};

type Nullable<T> = { [K in keyof T]: T[K] | null };
export type AiAction =
  | ({ type: "theme" } & Nullable<Partial<AppTheme>>)
  | ({ type: "look" } & Nullable<Look>)
  | { type: "app"; name: string | null; tagline: string | null; icon: string | null }
  | { type: "text"; key: string; value: string }
  | { type: "screen"; screenId: string; name: string | null; icon: string | null; visible: boolean | null }
  | { type: "order"; screenIds: string[] }
  | { type: "feature"; featureId: string; on: boolean }
  | { type: "addon"; addonId: string; on: boolean }
  | { type: "nav"; style: NavStyle }
  | { type: "remove_import"; screenId: string }
  | { type: "find_screens"; need: string; search: string };

export interface AiAnswer {
  reply: string;
  actions: AiAction[];
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);

/** Every text on a screen with its edit key and what it reads now */
function textsOf(screenId: string, blocks: unknown[], p: Project) {
  const out: Record<string, string> = {};
  blocks.forEach((block, index) => {
    for (const leaf of textLeaves(block)) {
      const key = `${screenId}:${index}:${leaf.path}`;
      out[key] = clip(p.texts[key] ?? leaf.value, 140);
    }
  });
  return out;
}

/** The app as Claude sees it: compact, with only the ids and keys it is allowed to edit */
export function aiContext(app: CatalogApp, p: Project, screenId?: string) {
  const roleName = (id?: string) => app.roles?.find((r) => r.id === id)?.name;
  return {
    template: app.name,
    category: app.category,
    name: p.name,
    tagline: p.tagline,
    icon: p.icon,
    theme: p.theme,
    look: { design: p.look?.design ?? app.look?.design ?? designOf(app.id), icons: p.look?.icons ?? "line", iconSize: p.look?.iconSize ?? "normal", text: p.look?.text ?? "normal", density: p.look?.density ?? "normal" },
    nav: p.nav,
    viewingScreen: screenId,
    features: app.features.map((f) => ({ id: f.id, name: f.name, on: !p.disabledFeatures.includes(f.id), core: !!f.core })),
    addons: ALL_ADDONS.map((a) => ({ id: a.id, name: a.name, on: p.addons.includes(a.id) })),
    screens: allScreens(app, p).map(({ screen, fromKit, fromAddon, role }) => {
      const owner = app.features.find((f) => f.screen === screen.id);
      const hidden = p.hiddenScreens.includes(screen.id) || (!!owner && p.disabledFeatures.includes(owner.id));
      return {
        id: screen.id,
        name: p.screenNames?.[screen.id]?.name ?? screen.name,
        icon: p.screenNames?.[screen.id]?.icon ?? screen.icon,
        ...(hidden ? { hidden: true } : {}),
        ...(roleName(role) && app.roles && app.roles.length > 1 ? { side: roleName(role) } : {}),
        ...(fromKit ? { borrowedFrom: fromKit } : {}),
        ...(fromAddon ? { fromAddon } : {}),
        texts: textsOf(screen.id, screen.blocks, p),
      };
    }),
  };
}

const HEX = /^#[0-9a-f]{6}$/i;
const FONTS: FontId[] = ["jakarta", "inter", "serif", "rounded", "grotesk", "mono"];
const pick = <T extends string>(v: unknown, ok: readonly T[]): T | undefined => (ok.includes(v as T) ? (v as T) : undefined);

/** Apply Claude's edits. Anything that names an id the app doesn't have is skipped, never guessed. */
export function applyAi(answer: AiAnswer, start: Project, app: CatalogApp) {
  let p: Project = structuredClone(start);
  const changes: string[] = [];
  const picks: PickGroup[] = [];
  const missed: string[] = [];
  let screen: string | undefined;

  const screens = allScreens(app, p);
  const screenById = (id: string) => screens.find((s) => s.screen.id === id);
  const keys = new Set<string>();
  for (const { screen: s } of screens) for (const k of Object.keys(textsOf(s.id, s.blocks, p))) keys.add(k);
  const nameOf = (id: string) => p.screenNames?.[id]?.name ?? screenById(id)?.screen.name ?? id;

  for (const a of answer.actions ?? []) {
    switch (a.type) {
      case "theme": {
        const t: AppTheme = { ...p.theme };
        if (a.primary && HEX.test(a.primary)) t.primary = a.primary.toUpperCase();
        if (a.accent && HEX.test(a.accent)) t.accent = a.accent.toUpperCase();
        if (a.mode === "light" || a.mode === "dark") t.mode = a.mode;
        const f = pick(a.font, FONTS);
        if (f) t.font = f;
        if (typeof a.radius === "number") t.radius = Math.max(0, Math.min(28, Math.round(a.radius)));
        const said = [
          t.primary !== p.theme.primary && `🎨 Colour → ${t.primary}`,
          t.accent !== p.theme.accent && `✨ Accent → ${t.accent}`,
          t.mode !== p.theme.mode && (t.mode === "dark" ? "🌙 Dark mode" : "☀️ Light mode"),
          t.font !== p.theme.font && `🔤 Font → ${t.font}`,
          t.radius !== p.theme.radius && `▢ Corners → ${t.radius}px`,
        ].filter(Boolean) as string[];
        if (said.length) (p = { ...p, theme: t, vibe: undefined }), changes.push(...said);
        break;
      }
      case "look": {
        const look: Look = { ...p.look };
        const design = pick(a.design, ["soft", "bold", "glass", "editorial"] as const);
        const icons = pick(a.icons, ["line", "tiles", "real", "brand"] as const);
        const iconSize = pick(a.iconSize, ["small", "normal", "large"] as const);
        const text = pick(a.text, ["small", "normal", "large"] as const);
        const density = pick(a.density, ["compact", "normal", "roomy"] as const);
        const was = { design: p.look?.design ?? designOf(app.id), icons: p.look?.icons ?? "line", iconSize: p.look?.iconSize ?? "normal", text: p.look?.text ?? "normal", density: p.look?.density ?? "normal" };
        const label: Record<string, string> = { soft: "soft & minimal", bold: "bold & vibrant", glass: "premium glass", editorial: "clean editorial", line: "clean line icons", tiles: "emoji on pastel tiles", real: "realistic 3D", brand: "brand colour" };
        if (design && design !== was.design) (look.design = design), changes.push(`💎 Design → ${label[design]}`);
        if (icons && icons !== was.icons) (look.icons = icons), changes.push(`🖼️ Icons → ${label[icons]}`);
        if (iconSize && iconSize !== was.iconSize) (look.iconSize = iconSize), changes.push(`🔍 Icons → ${iconSize}`);
        if (text && text !== was.text) (look.text = text), changes.push(`🔠 Text → ${text}`);
        if (density && density !== was.density) (look.density = density), changes.push(`📏 Spacing → ${density}`);
        p = { ...p, look };
        break;
      }
      case "app": {
        if (a.name?.trim() && a.name.trim() !== p.name) (p = { ...p, name: clip(a.name.trim(), 40) }), changes.push(`🏷️ Name → ${p.name}`);
        if (a.tagline?.trim() && a.tagline.trim() !== p.tagline) (p = { ...p, tagline: clip(a.tagline.trim(), 90) }), changes.push(`💬 Tagline updated`);
        if (a.icon?.trim() && a.icon.trim() !== p.icon) (p = { ...p, icon: [...a.icon.trim()].slice(0, 2).join("") }), changes.push(`${p.icon} App icon`);
        break;
      }
      case "text": {
        if (!keys.has(a.key) || typeof a.value !== "string" || !a.value.trim()) break;
        p = { ...p, texts: { ...p.texts, [a.key]: a.value.trim() } };
        const sid = a.key.split(":")[0];
        screen ??= sid;
        changes.push(`✍️ ${nameOf(sid)}: “${clip(a.value.trim(), 34)}”`);
        break;
      }
      case "screen": {
        const s = screenById(a.screenId);
        if (!s) break;
        const before = nameOf(a.screenId);
        const cur = p.screenNames?.[a.screenId] ?? {};
        const next = { ...cur };
        if (a.name?.trim() && a.name.trim() !== before) next.name = clip(a.name.trim(), 22);
        if (a.icon?.trim() && a.icon.trim() !== (cur.icon ?? s.screen.icon)) next.icon = [...a.icon.trim()].slice(0, 2).join("");
        if (next.name !== cur.name || next.icon !== cur.icon) {
          p = { ...p, screenNames: { ...p.screenNames, [a.screenId]: next } };
          changes.push(next.name !== cur.name ? `🏷️ ${before} → ${next.name}` : `${next.icon} ${before} tab icon`);
          screen ??= a.screenId;
        }
        if (a.visible === true) {
          const owner = app.features.find((f) => f.screen === a.screenId);
          if (p.hiddenScreens.includes(a.screenId) || (owner && p.disabledFeatures.includes(owner.id))) {
            p = { ...p, hiddenScreens: p.hiddenScreens.filter((x) => x !== a.screenId), disabledFeatures: p.disabledFeatures.filter((x) => x !== owner?.id) };
            changes.push(`👁️ ${nameOf(a.screenId)} shown`);
            screen ??= a.screenId;
          }
        } else if (a.visible === false && !p.hiddenScreens.includes(a.screenId)) {
          p = { ...p, hiddenScreens: [...p.hiddenScreens, a.screenId] };
          changes.push(`🙈 ${nameOf(a.screenId)} hidden`);
        }
        break;
      }
      case "order": {
        const ids = (a.screenIds ?? []).filter((id, i, all) => screenById(id) && all.indexOf(id) === i);
        if (!ids.length) break;
        const all = [...p.screenOrder, ...screens.map((s) => s.screen.id).filter((id) => !p.screenOrder.includes(id))];
        const order = [...ids, ...all.filter((id) => !ids.includes(id))];
        if (order.join() !== p.screenOrder.join()) (p = { ...p, screenOrder: order }), changes.push(`↕️ Screens reordered: ${ids.slice(0, 3).map(nameOf).join(", ")} first`);
        break;
      }
      case "feature": {
        const f = app.features.find((x) => x.id === a.featureId);
        if (!f) break;
        const on = !p.disabledFeatures.includes(f.id);
        if (a.on === on) break;
        if (!a.on && f.core) {
          missed.push(`“${f.name}” is the heart of this app, so it can't be switched off`);
          break;
        }
        p = { ...p, disabledFeatures: a.on ? p.disabledFeatures.filter((x) => x !== f.id) : [...p.disabledFeatures, f.id] };
        if (a.on && f.screen) p = { ...p, hiddenScreens: p.hiddenScreens.filter((x) => x !== f.screen) };
        changes.push(`${f.icon} ${f.name} ${a.on ? "on" : "off"}`);
        if (a.on && f.screen) screen ??= f.screen;
        break;
      }
      case "addon": {
        const ad = ALL_ADDONS.find((x) => x.id === a.addonId);
        if (!ad || p.addons.includes(ad.id) === a.on) break;
        p = withAddons(p, a.on ? [...p.addons, ad.id] : p.addons.filter((x) => x !== ad.id));
        changes.push(`${ad.icon} ${ad.name} ${a.on ? "added" : "removed"}`);
        if (a.on && ad.screenSpec) screen ??= ad.screenSpec.id;
        break;
      }
      case "nav": {
        const style = pick(a.style, ["tabs", "drawer", "top"] as const);
        if (!style || style === p.nav) break;
        p = { ...p, nav: style };
        changes.push(style === "drawer" ? "☰ Navigation → Side menu" : style === "top" ? "⬆️ Navigation → Top tabs" : "⬇️ Navigation → Bottom tabs");
        break;
      }
      case "remove_import": {
        const imp = (p.imports ?? []).find((i) => importId(i) === a.screenId);
        if (!imp) break;
        const name = nameOf(a.screenId);
        p = withImport(p, imp, false);
        changes.push(`🗑️ ${name} removed`);
        break;
      }
      case "find_screens": {
        const options = templateScreensFor(`${a.search} ${a.need}`, app, p, 3);
        if (options.length) picks.push({ ask: a.need.replace(/^(an?|the)\s+/i, "") || "that", options });
        else missed.push(`None of our templates has ${a.need} yet`);
        break;
      }
    }
  }
  return { project: p, changes, picks, missed, screen };
}
