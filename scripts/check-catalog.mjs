#!/usr/bin/env node
// Checks every catalog/<id>/app.json. Run: npm run check-catalog
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const catalogDir = join(root, "catalog");

const BLOCK_FIELDS = {
  header: ["title"], search: ["placeholder"], hero: ["title"], chips: ["items"], cards: ["items"],
  list: ["items"], stats: ["items"], progress: ["label", "value"], chart: ["values"], calendar: ["slots"],
  map: ["label"], chat: ["messages"], form: ["fields", "submit"], profile: ["name"], banner: ["text"],
  button: ["label"], table: ["columns", "rows"], auth: ["mode"],
  stories: ["items"], feed: ["posts"], reels: ["items"], player: ["title", "duration"], quiz: ["question", "options", "answer"],
  flashcards: ["cards"], timer: ["label", "seconds"], countdown: ["label", "minutes"], tracker: ["steps", "current"],
  seats: ["rows", "cols", "price"], swipe: ["items"], poll: ["question", "options"], carousel: ["items"], compare: ["before", "after"],
  qr: ["label"], streak: ["days"], checklist: ["items"], live: ["title", "viewers", "emoji"], ai: ["prompt", "answer"],
  record: ["label", "transcript"], kanban: ["columns"], counter: ["items"],
};
const FONTS = ["jakarta", "inter", "serif", "rounded", "grotesk", "mono"];
const HEX = /^#[0-9a-f]{6}$/i;
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

let errors = 0;
let warnings = 0;
const seen = new Map();
let samples = 0;
let real = 0;

const folders = readdirSync(catalogDir).filter((f) => statSync(join(catalogDir, f)).isDirectory());

for (const folder of folders) {
  const file = join(catalogDir, folder, "app.json");
  const err = (m) => { errors++; console.log(`  ❌ ${m}`); };
  const warn = (m) => { warnings++; console.log(`  ⚠️  ${m}`); };
  console.log(`\n${folder}`);
  if (!existsSync(file)) { err("missing app.json"); continue; }

  let a;
  try { a = JSON.parse(readFileSync(file, "utf8")); } catch (e) { err(`app.json is not valid JSON: ${e.message}`); continue; }

  if (a.sample) samples++; else real++;
  const todos = (JSON.stringify(a).match(/TODO/g) ?? []).length;
  if (todos) warn(`${todos} TODO placeholder(s) still to fill in`);
  for (const k of ["id", "name", "tagline", "description", "category", "platform", "icon"]) {
    if (typeof a[k] !== "string" || !a[k].trim()) err(`"${k}" is required`);
  }
  if (a.id !== folder) err(`"id" is "${a.id}" but the folder is "${folder}" — they must match`);
  if (a.id && !KEBAB.test(a.id)) err(`"id" must be lowercase-with-dashes`);
  if (seen.has(a.id)) err(`duplicate id, also used by ${seen.get(a.id)}`);
  seen.set(a.id, folder);
  if (!["mobile", "web"].includes(a.platform)) err(`"platform" must be "mobile" or "web"`);
  if (a.complexity !== undefined && !["starter", "standard", "advanced"].includes(a.complexity)) err(`"complexity" must be starter, standard or advanced`);
  const TIERS = ["Starter", "Growth", "Pro", "AI", "Mobile Lite", "Mobile Pro"];
  if (a.pricing) {
    const pr = a.pricing;
    if (!TIERS.includes(pr.tier)) err(`pricing.tier must be one of ${TIERS.join(", ")}`);
    for (const k of ["oneTime", "monthly", "yearOne"]) if (typeof pr[k] !== "number") err(`pricing.${k} must be a number (₹)`);
    if (typeof pr.trial !== "string") err(`pricing.trial must be text like "2 days"`);
  }
  if (a.channels !== undefined && (!Array.isArray(a.channels) || !a.channels.length)) err(`"channels" must be a list like ["Android", "iOS"]`);
  const roleIds = new Set();
  for (const r of a.roles ?? []) {
    for (const k of ["id", "name", "icon", "description"]) if (!r[k]) err(`role ${r.id ?? "?"}: "${k}" is required`);
    if (r.platform && !["mobile", "web"].includes(r.platform)) err(`role ${r.id}: platform must be "mobile" or "web"`);
    if (roleIds.has(r.id)) err(`role id "${r.id}" is used twice`);
    roleIds.add(r.id);
  }
  if (!Array.isArray(a.tags) || a.tags.length < 3) err(`"tags" needs at least 3 words (used for matching ideas)`);
  else if (a.tags.length < 5) warn(`only ${a.tags.length} tags; 6–10 make matching much better`);
  if (!a.keywords || a.keywords.length < 5) warn(`add 8–15 "keywords" (synonyms, business types) so more ideas find this app`);
  if (!Array.isArray(a.idealFor) || !a.idealFor.length) err(`"idealFor" needs at least one item`);

  const t = a.theme ?? {};
  if (!HEX.test(t.primary ?? "")) err(`theme.primary must be a hex colour like "#6C5CE7"`);
  if (!HEX.test(t.accent ?? "")) err(`theme.accent must be a hex colour`);
  if (!["light", "dark"].includes(t.mode)) err(`theme.mode must be "light" or "dark"`);
  if (!FONTS.includes(t.font)) err(`theme.font must be one of ${FONTS.join(", ")}`);
  if (typeof t.radius !== "number" || t.radius < 0 || t.radius > 32) err(`theme.radius must be a number 0–32`);

  const screens = Array.isArray(a.screens) ? a.screens : [];
  if (screens.length < 1) err(`"screens" needs at least one screen`);
  const screenIds = new Set();
  const featureIds = new Set((a.features ?? []).map((f) => f.id));

  for (const f of a.features ?? []) {
    for (const k of ["id", "name", "icon", "description"]) if (!f[k]) err(`feature ${f.id ?? "?"}: "${k}" is required`);
    if (f.id && !KEBAB.test(f.id)) err(`feature id "${f.id}" must be lowercase-with-dashes`);
  }
  if (!a.features?.length) err(`"features" needs at least one feature`);

  screens.forEach((s, si) => {
    if (!s.id || !s.name || !s.icon) err(`screen #${si + 1}: id, name and icon are required`);
    if (screenIds.has(s.id)) err(`screen id "${s.id}" is used twice`);
    if (s.role && !roleIds.has(s.role)) err(`screen "${s.id}": role "${s.role}" isn't in "roles"`);
    screenIds.add(s.id);
    (s.blocks ?? []).forEach((b, bi) => {
      const where = `screen "${s.id}" block #${bi + 1}`;
      const need = BLOCK_FIELDS[b.type];
      if (!need) return err(`${where}: unknown type "${b.type}". Allowed: ${Object.keys(BLOCK_FIELDS).join(", ")}`);
      for (const k of need) if (b[k] === undefined) err(`${where} (${b.type}): "${k}" is required`);
      if (b.feature && !featureIds.has(b.feature)) err(`${where}: feature "${b.feature}" doesn't exist in "features"`);
      for (const str of [b.title, b.subtitle, b.label].filter(Boolean)) if (str.length > 44) warn(`${where}: "${str.slice(0, 30)}…" is long and may wrap in the phone preview`);
    });
  });
  for (const f of a.features ?? []) {
    if (f.screen && !screenIds.has(f.screen)) err(`feature "${f.id}" owns screen "${f.screen}" which doesn't exist`);
    if (f.screen && screens[0]?.id === f.screen && !f.core) err(`feature "${f.id}" owns the home screen; make it core or point it at another screen`);
  }
  if (screens[0]?.role && a.roles?.length && screens[0].role !== a.roles[0].id) err(`the first screen must belong to the main role "${a.roles[0].id}"`);
  for (const r of a.roles ?? []) {
    const own = screens.filter((s) => (s.role ?? a.roles[0].id) === r.id);
    if (!own.length) err(`role "${r.id}" has no screens; give it at least one`);
  }
  if (a.source && !existsSync(resolve(root, a.source))) warn(`source folder "${a.source}" not found`);
  if (a.demo?.webBuild && !existsSync(resolve(root, a.demo.webBuild))) warn(`demo.webBuild folder "${a.demo.webBuild}" not found`);
  const shots = join(catalogDir, folder, "screens");
  if (existsSync(shots)) console.log(`  🖼️  ${readdirSync(shots).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)).length} screenshot(s)`);
}

// ---- compare with catalog-source/karo-kits.json (the spreadsheet)
const sourceFile = join(root, "catalog-source", "karo-kits.json");
if (existsSync(sourceFile)) {
  const { kits } = JSON.parse(readFileSync(sourceFile, "utf8"));
  const missing = kits.filter((k) => !existsSync(join(catalogDir, k.id, "app.json")));
  let mismatched = 0;
  for (const k of kits) {
    const f = join(catalogDir, k.id, "app.json");
    if (!existsSync(f)) continue;
    let a;
    try { a = JSON.parse(readFileSync(f, "utf8")); } catch { continue; }
    const diffs = [];
    if (a.name !== k.name) diffs.push(`name "${a.name}" ≠ "${k.name}"`);
    if (a.category !== k.category) diffs.push(`category "${a.category}" ≠ "${k.category}"`);
    for (const key of ["tier", "oneTime", "monthly", "yearOne", "trial"]) if (a.pricing?.[key] !== k.pricing[key]) diffs.push(`pricing.${key} ${a.pricing?.[key]} ≠ ${k.pricing[key]}`);
    if (k.roles && (a.roles ?? []).length !== k.roles.length) diffs.push(`${(a.roles ?? []).length} roles, sheet lists ${k.roles.length} (${k.roles.join(" + ")})`);
    if (diffs.length) { mismatched++; errors++; console.log(`\n${k.id}\n  ❌ differs from the sheet: ${diffs.join("; ")}`); }
  }
  const extra = folders.filter((f) => !kits.some((k) => k.id === f));
  console.log(`\nSheet: ${kits.length} kits · ${kits.length - missing.length} built · ${missing.length} still to build${mismatched ? ` · ${mismatched} differ from the sheet` : ""}${extra.length ? ` · ${extra.length} not in the sheet (${extra.join(", ")})` : ""}`);
  if (missing.length && process.argv.includes("--missing")) console.log(missing.map((k) => `  - ${k.id}`).join("\n"));
}

console.log(`\n${folders.length} apps · ${real} yours · ${samples} samples`);
if (samples && real >= 10) console.log(`Tip: delete the sample folders (sample: true) once your own apps are in.`);
console.log(errors ? `❌ ${errors} error(s), ${warnings} warning(s)` : `✅ All good${warnings ? ` (${warnings} warning(s))` : ""}`);
process.exit(errors ? 1 : 0);
