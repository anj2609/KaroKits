#!/usr/bin/env node
// Collects the app's own built-in words (buttons, empty states, checkout and booking flows…) from the
// preview components into src/lib/uiStrings.json, so they can be translated with the client's words.
// Run after changing text in those components: npm run ui-strings
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const FILES = ["src/components/Device.tsx", "src/components/Blocks.tsx", "src/components/RichBlocks.tsx", "src/components/Play.tsx", "src/runtime/flows.tsx", "src/runtime/live.tsx"];
const out = new Set();
const CODE = /[(){};=`$[\]|\\<>]|=>|&&|\b(case|return|const|function|import|export)\b|\b[a-z]\w*\.[a-z]\w*|\w_\w|\.(jpg|png|pdf)\b/;
const keep = (t) => {
  t = t.replace(/\s+/g, " ").trim();
  if (t.length < 2 || /^[,.:;]/.test(t) || !/[A-Za-z]{2}/.test(t) || CODE.test(t)) return;
  // class names and keywords: "rb-slide", "live", "auto"
  if (/^[a-z]+(-[a-z]+)*$/.test(t)) return;
  out.add(t);
};
for (const f of FILES) {
  const s = readFileSync(resolve(root, f), "utf8");
  // text between JSX tags: >Your cart is empty<
  for (const m of s.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)(?=[<{])/g)) keep(m[1]);
  // labels in props and objects: placeholder="Search", title: "Payment failed"
  for (const m of s.matchAll(/\b(?:placeholder|title|aria-label|label|sub|cta|text|msg|hint|note|body|empty|heading|button|action|name|desc|detail|tip)\s*[:=]\s*"([^"\n]*[A-Za-z][^"\n]*)"/g)) keep(m[1]);
  // messages passed to flash(…), toast(…), setSheet titles
  for (const m of s.matchAll(/\b(?:flash|say|toast)\(\s*"([^"\n]*[A-Za-z][^"\n]*)"/g)) keep(m[1]);
}
// the store app's own words (karokits_app), translated with the rest
for (const t of ["Next", "Again", "Check in today", "Checked in today ✓", "LIVE", "Recording…", "More", "Language", "Type a message…"]) out.add(t);
const list = [...out].filter((t) => !/^(true|false|null|undefined|none|auto)$/i.test(t)).sort((a, b) => a.localeCompare(b));
writeFileSync(resolve(root, "src/lib/uiStrings.json"), JSON.stringify(list, null, 1) + "\n");
console.log(`${list.length} built-in phrases → src/lib/uiStrings.json`);
