#!/usr/bin/env node
// Copies web builds (e.g. `flutter build web`) named in demo.webBuild into public/demos/<id>/
// so the portal can run the real app inside the phone frame. Run: npm run sync-demos
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const catalogDir = join(root, "catalog");
let count = 0;

for (const folder of readdirSync(catalogDir)) {
  const file = join(catalogDir, folder, "app.json");
  if (!existsSync(file)) continue;
  const app = JSON.parse(readFileSync(file, "utf8"));
  if (!app.demo?.webBuild) continue;
  const from = resolve(root, app.demo.webBuild);
  const index = join(from, "index.html");
  if (!existsSync(index)) {
    console.log(`⚠️  ${app.id}: no index.html in ${app.demo.webBuild} (build the web version first)`);
    continue;
  }
  const to = join(root, "public", "demos", app.id);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
  // Flutter and most SPA builds assume they live at "/"; point them at their new folder
  const html = readFileSync(join(to, "index.html"), "utf8").replace(/<base href="[^"]*">/, `<base href="/demos/${app.id}/">`);
  writeFileSync(join(to, "index.html"), html);
  writeFileSync(join(to, "synced.json"), JSON.stringify({ id: app.id, from: app.demo.webBuild, at: new Date().toISOString() }));
  console.log(`✅ ${app.id}: live demo copied to public/demos/${app.id}/`);
  count++;
}
console.log(count ? `${count} demo(s) ready. Restart npm run dev if it is running.` : "No apps with demo.webBuild found.");
