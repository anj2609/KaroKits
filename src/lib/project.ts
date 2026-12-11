import { useSyncExternalStore } from "react";
import { getApp, screenRole } from "../catalog";
import { ADDONS, addonScreen, getAddon } from "../catalog/addons";
import type { AppTheme, Block, CatalogApp, Screen } from "../catalog/types";

export type NavStyle = "tabs" | "drawer" | "top";
export interface Look {
  design?: import("../catalog/types").Design;
  /** tiles: pastel tiles · real: full-size 3D emoji, no tile · brand: tiles in the brand colour */
  icons?: "line" | "tiles" | "real" | "brand";
  iconSize?: "small" | "normal" | "large";
  text?: "small" | "normal" | "large";
  density?: "compact" | "normal" | "roomy";
}

/** One user's customised copy of a template */
export interface Project {
  id: string;
  templateId: string;
  name: string;
  tagline: string;
  icon: string;
  theme: AppTheme;
  vibe?: string;
  /** Template feature ids switched off */
  disabledFeatures: string[];
  /** Power-up ids switched on */
  addons: string[];
  /** Screen ids the user chose to hide */
  hiddenScreens: string[];
  /** Screen order chosen by the user (template + power-up screens) */
  screenOrder: string[];
  nav: NavStyle;
  /** "<screenId>:<blockIndex>:<field path>" -> replacement text */
  texts: Record<string, string>;
  idea?: string;
  /** Studio steps the user has completed */
  done: string[];
  /** Power-ups the project started with (picked from the idea), so later changes count as the client's own */
  startAddons?: string[];
  badges: string[];
  /** Designed icon (gradient tile + glyph). Leave out for the plain emoji on the app colours. */
  iconStyle?: import("./icons").IconStyle;
  /** Screens borrowed from other kits ("add anything from any template") */
  imports?: ImportedScreen[];
  /** Look & feel set by asking: overall design, icon style and size, text size, spacing */
  look?: Look;
  /** Screens the client renamed or gave a new tab icon ("rename Menu to Services") */
  screenNames?: Record<string, { name?: string; icon?: string }>;
  /** Languages the app speaks (Studio → Words & languages); leave out for English only */
  languages?: import("./i18n").Languages;
  /** App store publishing choices (Studio → Go live) */
  publish?: {
    stores: ("play" | "appstore")[];
    account: "managed" | "own";
    /** Publishing-server connection id per store (the keys themselves stay on the server) */
    connections?: { play?: string; appstore?: string };
    /** Android package name and iOS bundle id, e.g. com.towneats.app. Fixed once the app is in a store. */
    appId?: string;
    /** Google Play track for the next release */
    track?: "internal" | "production";
    /** The latest release started from the Studio */
    releaseId?: string;
    /** Only the fields the client edited; the rest is written fresh from the kit (draftListing).
     *  `category` is the old single field from before Play and App Store categories were split. */
    listing?: { title?: string; shortDescription?: string; fullDescription?: string; category?: string; playCategory?: string; appStoreCategory?: string; privacyUrl?: string; supportEmail?: string };
    /** Content rating answers; left out until the client changes one */
    rating?: Partial<import("../catalog/publishing").RatingAnswers>;
  };
  /** Real payments (Payments power-up). The secret stays on the server; this is the public part,
   *  copied from the server so the app knows to open the real checkout. */
  payments?: { setup: "own" | "managed"; status: "connected" | "requested"; keyId?: string; mode?: "test" | "live" };
  launchedAt?: number;
  createdAt: number;
  updatedAt: number;
}

const KEY = "karokits.projects.v1";

function load(): Project[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Project[]) : [];
  } catch {
    return [];
  }
}

let projects: Project[] = load();
const listeners = new Set<() => void>();

function emit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(projects));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
  listeners.forEach((l) => l());
}

export function useProjects(): Project[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => projects,
  );
}

export function getProject(id: string): Project | undefined {
  return projects.find((p) => p.id === id);
}

export function saveProject(p: Project) {
  const next = { ...p, updatedAt: Date.now() };
  const i = projects.findIndex((x) => x.id === p.id);
  projects = i >= 0 ? projects.map((x, j) => (j === i ? next : x)) : [next, ...projects];
  emit();
}

export function deleteProject(id: string) {
  projects = projects.filter((p) => p.id !== id);
  emit();
}

export function duplicateProject(id: string): Project | undefined {
  const src = getProject(id);
  if (!src) return;
  const copy: Project = { ...structuredClone(src), id: newId(), name: `${src.name} copy`, createdAt: Date.now(), launchedAt: undefined };
  saveProject(copy);
  return copy;
}

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

export interface ImportedScreen {
  kitId: string;
  screenId: string;
  /** Which side of this app gets the screen (defaults to the main role) */
  role?: string;
}
export const importId = (i: ImportedScreen) => `imp~${i.kitId}~${i.screenId}`;

export function createProject(app: CatalogApp, opts: ProjectOpts = {}): Project {
  const p = draftProject(app, opts);
  saveProject(p);
  return p;
}

type ProjectOpts = { idea?: string; addons?: string[]; name?: string; tagline?: string; imports?: ImportedScreen[] };

/** A project that isn't saved yet (used to preview the app built for an idea) */
export function draftProject(app: CatalogApp, opts: ProjectOpts = {}, id = newId()): Project {
  const addons = (opts.addons ?? []).filter((id) => getAddon(id));
  const p: Project = {
    id,
    templateId: app.id,
    name: opts.name || app.name,
    tagline: opts.tagline || app.tagline,
    icon: app.icon,
    theme: { ...app.theme },
    disabledFeatures: [],
    addons,
    startAddons: addons,
    hiddenScreens: [],
    imports: opts.imports ?? [],
    screenOrder: [...app.screens.map((s) => s.id), ...(opts.imports ?? []).map(importId), ...addonScreenIds(addons)],
    nav: "tabs",
    texts: {},
    idea: opts.idea,
    done: [],
    badges: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  return p;
}

function addonScreenIds(addonIds: string[]): string[] {
  return addonIds.map((id) => getAddon(id)?.screenSpec?.id).filter((x): x is string => !!x);
}

export interface ResolvedBlock {
  block: Block;
  /** index in the screen's original block list, used for text overrides */
  index: number;
}

export interface ResolvedScreen {
  screen: Screen;
  blocks: ResolvedBlock[];
  fromAddon?: string;
  /** Name of the kit this screen was borrowed from */
  fromKit?: string;
  /** Role this screen belongs to (undefined for single-role kits) */
  role?: string;
}

/** All screens that could exist for this project, enabled or not */
export function allScreens(app: CatalogApp, project?: Project): { screen: Screen; fromAddon?: string; fromKit?: string; role?: string }[] {
  const base = app.screens.map((screen) => ({ screen, role: screenRole(app, screen) }));
  if (!project) return base;
  // power-up screens belong to the main role (the customer side)
  const extra = project.addons
    .map((id) => getAddon(id))
    .filter((a) => a?.screenSpec)
    .map((a) => ({ screen: addonScreen(a!, app)!, fromAddon: a!.id, role: app.roles?.[0]?.id }));
  const imported = (project.imports ?? []).flatMap((i) => {
    const kit = getApp(i.kitId);
    const sc = kit?.screens.find((x) => x.id === i.screenId);
    if (!kit || !sc) return [];
    return [{ screen: { ...sc, id: importId(i), role: undefined }, fromKit: kit.name, role: i.role ?? app.roles?.[0]?.id }];
  });
  return [...base, ...imported, ...extra];
}

/** Why a screen is not shown, or null when it is shown */
export function screenOffReason(app: CatalogApp, project: Project, screenId: string): string | null {
  const owner = app.features.find((f) => f.screen === screenId);
  if (owner && project.disabledFeatures.includes(owner.id)) return `“${owner.name}” is off`;
  if (project.hiddenScreens.includes(screenId)) return "Hidden";
  return null;
}

/** The screens the preview shows, in the user's order, with feature-gated blocks removed.
 *  Pass a role to get only that side of a multi-sided kit. */
export function resolveScreens(app: CatalogApp, project?: Project, role?: string): ResolvedScreen[] {
  const disabled = new Set(project?.disabledFeatures ?? []);
  const candidates = allScreens(app, project).filter((c) => !role || !app.roles?.length || c.role === role);
  const order = project?.screenOrder ?? [];
  const sorted = [...candidates].sort((a, b) => {
    const ia = order.indexOf(a.screen.id);
    const ib = order.indexOf(b.screen.id);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });

  return sorted
    .filter(({ screen }) => !project || !screenOffReason(app, project, screen.id))
    .map(({ screen, fromAddon, fromKit, role: r }) => ({
      screen: project?.screenNames?.[screen.id] ? { ...screen, ...project.screenNames[screen.id] } : screen,
      fromAddon,
      fromKit,
      role: r,
      blocks: screen.blocks
        .map((block, index) => ({ block, index }))
        .filter(({ block }) => !block.feature || !disabled.has(block.feature)),
    }));
}

/** Keep screenOrder in sync after power-ups change */
export function withAddons(project: Project, addons: string[]): Project {
  const added = addonScreenIds(addons.filter((a) => !project.addons.includes(a)));
  const removedScreens = new Set(addonScreenIds(project.addons.filter((a) => !addons.includes(a))));
  return {
    ...project,
    addons,
    screenOrder: [...project.screenOrder.filter((s) => !removedScreens.has(s)), ...added],
  };
}

/** Whether the client has made a step their own: by walking through it in the Studio,
 *  or by changing the same things another way (the Magic bar, the preview). */
export function stepDone(project: Project, app: CatalogApp, step: "style" | "features" | "screens"): boolean {
  if (project.done.includes(step)) return true;
  if (step === "style") {
    const t = project.theme;
    const k = app.theme;
    return !!project.vibe || t.primary !== k.primary || t.accent !== k.accent || t.mode !== k.mode || t.font !== k.font || t.radius !== k.radius;
  }
  if (step === "features") {
    const start = project.startAddons ?? [];
    return project.disabledFeatures.length > 0 || project.addons.length !== start.length || project.addons.some((a) => !start.includes(a));
  }
  const kitOrder = app.screens.map((s) => s.id);
  const ownOrder = project.screenOrder.filter((id) => kitOrder.includes(id));
  return project.hiddenScreens.length > 0 || project.nav !== "tabs" || ownOrder.some((id, i) => id !== kitOrder[i]);
}

export function readiness(project: Project, app: CatalogApp): number {
  let score = 0;
  if (project.name.trim() && project.name !== app.name) score += 15;
  if (project.icon !== app.icon || project.tagline !== app.tagline) score += 5;
  if (stepDone(project, app, "style")) score += 15;
  if (stepDone(project, app, "features")) score += 15;
  if (stepDone(project, app, "screens")) score += 10;
  if (Object.keys(project.texts).length > 0) score += 10;
  if (project.done.includes("words")) score += 5;
  if (project.publish?.stores.length) score += 5;
  if (project.launchedAt) score += 20;
  return Math.min(100, score);
}

export const ALL_ADDONS = ADDONS;

/** Add or remove a borrowed screen, keeping the screen order in sync */
export function withImport(project: Project, imp: ImportedScreen, on: boolean): Project {
  const id = importId(imp);
  const list = (project.imports ?? []).filter((i) => importId(i) !== id);
  return {
    ...project,
    imports: on ? [...list, imp] : list,
    screenOrder: on ? [...project.screenOrder.filter((x) => x !== id), id] : project.screenOrder.filter((x) => x !== id),
  };
}

/** Set "items.2.title" inside a block copy */
function setPath(obj: Record<string, unknown>, path: string, value: string) {
  const parts = path.split(".");
  let cur: unknown = obj;
  for (const p of parts.slice(0, -1)) {
    if (cur === null || typeof cur !== "object") return;
    cur = (cur as Record<string, unknown>)[p];
  }
  if (cur !== null && typeof cur === "object") (cur as Record<string, unknown>)[parts[parts.length - 1]] = value;
}

/**
 * The customer app exactly as the client finished it: the main role's screens in their order,
 * hidden and switched-off parts removed, power-up and borrowed screens included, and every
 * text the client typed over applied. This is what the store app (karokits_app) renders.
 */
export function appScreensFor(app: CatalogApp, project: Project, translations?: Record<string, string>): { id: string; name: string; icon: string; blocks: Block[] }[] {
  const role = app.roles?.[0]?.id;
  return resolveScreens(app, project, role).map(({ screen, blocks }) => ({
    id: screen.id,
    name: translations?.[`screen:${screen.id}`] ?? screen.name,
    icon: screen.icon,
    blocks: blocks.map(({ block, index }) => {
      const copy = structuredClone(block) as unknown as Record<string, unknown>;
      delete copy.feature;
      const prefix = `${screen.id}:${index}:`;
      // the client's own words, then (for another language) their translation
      for (const words of [project.texts, translations ?? {}])
        for (const [key, value] of Object.entries(words)) if (key.startsWith(prefix)) setPath(copy, key.slice(prefix.length), value);
      return copy as unknown as Block;
    }),
  }));
}
