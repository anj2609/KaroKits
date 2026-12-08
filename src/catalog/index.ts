import type { EngineConfig } from "../engine/types";
import type { AppManifest, CatalogApp } from "./types";

/**
 * Loads every app in /catalog automatically.
 * Drop a folder with an app.json in /catalog and it appears in the portal — no code changes.
 */
const manifests = import.meta.glob<AppManifest>("/catalog/*/app.json", {
  eager: true,
  import: "default",
});

const screenshotUrls = import.meta.glob<string>("/catalog/*/screens/*.{png,jpg,jpeg,webp,gif}", {
  eager: true,
  query: "?url",
  import: "default",
});

function folderOf(path: string): string {
  // "/catalog/<id>/app.json" -> "<id>"
  return path.split("/")[2] ?? "";
}

const shotsByApp = new Map<string, string[]>();
for (const [path, url] of Object.entries(screenshotUrls)) {
  const id = folderOf(path);
  const list = shotsByApp.get(id) ?? [];
  list.push(url);
  shotsByApp.set(id, list);
}

/**
 * The store app every kit builds from unless its app.json names its own Flutter project:
 * karokits_app renders the client's finished screens from their blueprint. Relative to app-portal.
 */
export const SHARED_APP_SOURCE = "../karokits_app";

export const CATALOG: CatalogApp[] = Object.entries(manifests)
  .map(([path, manifest]) => {
    const id = manifest.id || folderOf(path);
    return {
      ...manifest,
      source: manifest.source ?? SHARED_APP_SOURCE,
      id,
      screenshots: (shotsByApp.get(id) ?? []).sort(),
    };
  })
  // Real kits first, then samples, alphabetical inside each group
  .sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || a.name.localeCompare(b.name));

/** The role a screen belongs to (screens without one belong to the main role) */
export function screenRole(app: AppManifest, screen: { role?: string }): string | undefined {
  return screen.role ?? app.roles?.[0]?.id;
}

/** Preview frame for a role */
export function rolePlatform(app: AppManifest, roleId?: string) {
  return app.roles?.find((r) => r.id === roleId)?.platform ?? app.platform;
}

const byId = new Map(CATALOG.map((app) => [app.id, app]));

export function getApp(id: string): CatalogApp | undefined {
  return byId.get(id);
}

export function categoriesInCatalog(): string[] {
  return [...new Set(CATALOG.map((a) => a.category))].sort();
}

export type { CatalogApp } from "./types";

/** Working-app configs: catalog/<id>/engine.json. Kits with one can run for real, not just preview. */
const engineFiles = import.meta.glob<EngineConfig>("/catalog/*/engine.json", { eager: true, import: "default" });
const engines = new Map(Object.entries(engineFiles).map(([path, cfg]) => [folderOf(path), cfg]));

export function getEngine(id: string): EngineConfig | undefined {
  return engines.get(id);
}
