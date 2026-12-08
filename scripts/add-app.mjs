#!/usr/bin/env node
// Creates a new catalog entry to fill in.
// Usage: npm run add-app -- "My Kit Name" [--web] [--tier Growth] [--source ../path/to/code]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const valueOf = (flag) => (args.indexOf(flag) >= 0 ? args[args.indexOf(flag) + 1] : undefined);
const name = args.find((a, i) => !a.startsWith("--") && !["--source", "--tier"].includes(args[i - 1]));
if (!name) {
  console.log('Usage: npm run add-app -- "My Kit Name" [--web] [--tier Starter|Growth|Pro|AI|"Mobile Lite"|"Mobile Pro"] [--source ../path/to/code]');
  process.exit(1);
}
const platform = args.includes("--web") ? "web" : "mobile";
const source = valueOf("--source");
const tierName = valueOf("--tier") ?? (platform === "web" ? "Growth" : "Mobile Lite");
const { tiers } = JSON.parse(readFileSync(join(resolve(import.meta.dirname, ".."), "catalog-source", "karo-kits.json"), "utf8"));
const tier = tiers.find((t) => t.tier.toLowerCase() === tierName.toLowerCase());
if (!tier) {
  console.log(`Unknown tier "${tierName}". Use one of: ${tiers.map((t) => t.tier).join(", ")}`);
  process.exit(1);
}
const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const dir = join(resolve(import.meta.dirname, ".."), "catalog", id);

if (existsSync(join(dir, "app.json"))) {
  console.log(`catalog/${id}/app.json already exists`);
  process.exit(1);
}

const manifest = {
  id,
  name,
  tagline: "TODO: one short line about what it does",
  description: "TODO: two or three sentences. Who uses it and what they get.",
  category: "TODO: e.g. Booking & Services, Finance, Education (see src/catalog/categories.ts)",
  platform,
  icon: "✨",
  tags: ["todo", "five", "to", "ten", "words"],
  keywords: ["synonyms", "business types", "what people would type"],
  idealFor: ["TODO: who it suits"],
  channels: platform === "web" ? ["Web", "Android"] : ["Android", "iOS", "Web admin"],
  pricing: { tier: tier.tier, oneTime: tier.oneTime, monthly: tier.monthly, yearOne: tier.oneTime + tier.monthly * 12, trial: tier.trial },
  inspiredBy: [],
  theme: { primary: "#6C5CE7", accent: "#FFB86B", mode: "light", font: "jakarta", radius: 16 },
  stack: [],
  ...(source ? { source } : {}),
  roles: [
    { id: "customer", name: "Customer", icon: "🙋", description: "TODO: what the main user does" },
    { id: "admin", name: "Admin", icon: "🛠️", description: "TODO: what the owner manages", platform: "web" },
  ],
  features: [
    { id: "main", name: "TODO main feature", icon: "⭐", description: "TODO: what the user gets.", core: true },
    { id: "extra", name: "TODO optional feature", icon: "🎁", description: "TODO: switching this off hides the Extra screen.", screen: "extra" },
  ],
  screens: [
    {
      id: "home",
      name: "Home",
      icon: "🏠",
      blocks: [
        { type: "header", title: `Welcome to ${name}`, subtitle: "TODO subtitle" },
        { type: "hero", title: "TODO headline", subtitle: "TODO", cta: "Get started", emoji: "✨" },
        { type: "list", title: "TODO section", items: [{ title: "Item one", subtitle: "Detail", emoji: "📌", meta: "₹99" }] },
      ],
    },
    {
      id: "extra",
      name: "Extra",
      icon: "🎁",
      blocks: [{ type: "header", title: "TODO" }, { type: "button", label: "TODO" }],
    },
    {
      id: "admin-home",
      name: "Dashboard",
      icon: "📊",
      role: "admin",
      blocks: [
        { type: "header", title: "TODO admin dashboard" },
        { type: "stats", items: [{ label: "Orders", value: "128" }, { label: "Revenue", value: "₹42k" }] },
      ],
    },
  ],
};

mkdirSync(join(dir, "screens"), { recursive: true });
writeFileSync(join(dir, "app.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`✅ Created catalog/${id}/app.json`);
console.log(`   1. Fill in the TODOs (CATALOG_GUIDE.md explains every field). Plan: ${tier.tier}.`);
console.log(`   2. Optional: drop screenshots in catalog/${id}/screens/`);
console.log(`   3. Run: npm run check-catalog`);
