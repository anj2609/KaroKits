#!/usr/bin/env node
/**
 * Write the blueprint for any kit, as the Studio would make it with no changes.
 *
 *   npm run blueprint -- food-delivery-app --name TownEats > towneats.blueprint.json
 *   npm run blueprint -- salon-spa-booking --out ../karokits_app/assets/karokits/blueprint.json
 *   npm run blueprint -- --all --out-dir ../karokits_app/test/blueprints     (one file per kit)
 *
 * Useful to try the store app (karokits_app) with any kit, or to test the publishing server.
 */
import { writeFileSync } from "node:fs";
import { createServer } from "vite";

const args = process.argv.slice(2);
const opt = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const kitId = args.find((a, i) => !a.startsWith("--") && !["--name", "--out", "--out-dir"].includes(args[i - 1]));
const all = args.includes("--all");
if (!kitId && !all) {
  console.error("Usage: npm run blueprint -- <kit-id> [--name \"App name\"] [--out file.json]");
  process.exit(1);
}

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
try {
  const { getApp } = await vite.ssrLoadModule("/src/catalog/index.ts");
  const { draftProject } = await vite.ssrLoadModule("/src/lib/project.ts");
  const { buildBlueprint } = await vite.ssrLoadModule("/src/lib/blueprint.ts");
  if (all) {
    const { CATALOG } = await vite.ssrLoadModule("/src/catalog/index.ts");
    const dir = opt("--out-dir");
    if (!dir) throw new Error("--all needs --out-dir");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(dir, { recursive: true });
    for (const kit of CATALOG) writeFileSync(`${dir}/${kit.id}.json`, JSON.stringify(buildBlueprint(kit, draftProject(kit)), null, 2) + "\n");
    console.error(`Wrote ${CATALOG.length} blueprints to ${dir}`);
    process.exit(0);
  }
  const app = getApp(kitId);
  if (!app) throw new Error(`No kit called ${kitId}`);
  const project = draftProject(app, { name: opt("--name") });
  const json = JSON.stringify(buildBlueprint(app, project), null, 2);
  const out = opt("--out");
  if (out) {
    writeFileSync(out, json + "\n");
    console.error(`Wrote ${out} (${app.name}, ${project.name})`);
  } else process.stdout.write(json + "\n");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await vite.close();
}
