import type { CatalogApp } from "../catalog/types";
import { createProject } from "./project";
import { navigate } from "./router";

/** Make the user's own copy of a template and jump into the Studio */
export function startRemix(app: CatalogApp, opts: { idea?: string; addons?: string[]; name?: string } = {}) {
  const p = createProject(app, opts);
  navigate(`/studio/${p.id}`);
}
