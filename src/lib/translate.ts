import type { CatalogApp } from "../catalog/types";
import { aiApi } from "./ai";
import { langInfo, putTranslations, sourceStrings, staleKeys } from "./i18n";
import type { Project } from "./project";

const CHUNK = 120;
const PARALLEL = 3;

export interface TranslateProgress {
  lang: string;
  done: number;
  total: number;
}

/**
 * Translate every word of the app that's new or changed into `lang` with Claude, a batch at a time.
 * Each finished batch is saved straight away (through `save`), so the preview fills in as it goes and
 * nothing is lost if it stops halfway. The same English text is translated once and reused.
 */
export async function translateProject(
  app: CatalogApp,
  project: Project,
  lang: string,
  save: (change: (p: Project) => Project) => void,
  onProgress?: (p: TranslateProgress) => void,
): Promise<number> {
  if (lang === "en") return 0;
  const src = sourceStrings(app, project);
  const keys = staleKeys(app, project, lang);
  if (!keys.length) return 0;
  const byText = new Map<string, string[]>();
  for (const k of keys) byText.set(src[k], [...(byText.get(src[k]) ?? []), k]);
  const texts = [...byText.keys()];
  const chunks: string[][] = [];
  for (let i = 0; i < texts.length; i += CHUNK) chunks.push(texts.slice(i, i + CHUNK));

  const info = langInfo(lang);
  const context = `${project.name}, ${app.category.toLowerCase()} app${project.tagline ? `: ${project.tagline}` : ""}`;
  let done = 0;
  onProgress?.({ lang, done, total: texts.length });
  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const chunk = chunks[next++];
      const { texts: out } = await aiApi.translate({ language: info.name, code: lang, texts: chunk, context });
      const entries: Record<string, string> = {};
      chunk.forEach((en, i) => {
        for (const k of byText.get(en) ?? []) entries[k] = out[i] ?? en;
      });
      save((p) => putTranslations(p, lang, entries, src));
      done += chunk.length;
      onProgress?.({ lang, done, total: texts.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, chunks.length) }, worker));
  return texts.length;
}
