/**
 * Visual audit of the portal's own pages (home, explore, idea results, kit detail, my apps,
 * every Studio step) at desktop, laptop and phone widths, in a headless Chrome.
 * Kit screens themselves are covered by ui-audit-run.mjs; this looks at the page around them.
 * Needs the dev server running (npm run dev, port 5180).
 *   node scripts/ui-audit-pages.mjs
 * Finds: text overlapping text, previews covering text, content escaping its card,
 * sideways scrolling, cut-off text, a lone tile left on the last row of a 2-column grid,
 * broken images and leaked "undefined"/"NaN".
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.PORTAL_URL ?? "http://localhost:5180/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ROUTES = [
  "#/",
  "#/explore",
  "#/match?idea=GST%20billing%20and%20stock%20for%20my%20hardware%20shop",
  "#/match?idea=bridal%20makeup%20salon%20bookings",
  "#/match?idea=bike%20taxi%20for%20my%20town",
  "#/match?idea=online%20classes%20for%20kids%20with%20quizzes",
  "#/app/gst-billing",
  "#/app/salon-spa-booking",
  "#/app/bike-taxi-auto-app",
  "#/app/docs-help-centre-site",
  "#/app/mobile-billing-gst-app",
  "#/my-apps",
];
const WIDTHS = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "laptop", width: 1024, height: 768, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
];

/** Runs in the page; returns [kind, what] rows */
const CHECK = String.raw`(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // scroll through so lazy previews render, then back to the top
  const H = document.scrollingElement.scrollHeight;
  for (let y = 0; y < H; y += innerHeight * 0.8) { scrollTo(0, y); await sleep(120); }
  scrollTo(0, 0); await sleep(600);
  const out = [];
  const seen = new Set();
  const add = (kind, what) => { const k = kind + what; if (!seen.has(k)) { seen.add(k); out.push([kind, what]); } };
  const sig = (e) => {
    const c = typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : e.tagName.toLowerCase();
    return c + ' "' + (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 30) + '"';
  };
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (let p = e; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity < 0.2) return false;
    }
    return true;
  };
  const fixed = (e) => { for (let p = e; p; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === "fixed" || pos === "sticky") return true; } return false; };
  const inKit = (e) => e.closest(".dv-root");
  // kit screens are audited separately (ui-audit-run.mjs): skip everything inside a preview
  const all = [...document.querySelectorAll("body *")].filter((e) => !e.closest("script,style,svg,.boot") && !e.parentElement.closest(".dv-root"));

  // sideways scrolling
  if (document.scrollingElement.scrollWidth > innerWidth + 1) add("page scrolls sideways", document.scrollingElement.scrollWidth + "px wide in " + innerWidth + "px");

  // text leaves outside kit previews
  const leaves = all.filter((e) => !inKit(e) && !fixed(e) && !e.closest("[aria-hidden=true]") && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && visible(e));
  const rects = leaves.map((e) => e.getBoundingClientRect());
  const hit = (a, b, pad = 2) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > pad && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > pad;
  // sweep by top edge so only rows that share height get compared
  const order = leaves.map((_, i) => i).sort((a, b) => rects[a].top - rects[b].top);
  for (let x = 0; x < order.length; x++)
    for (let y = x + 1; y < order.length && rects[order[y]].top < rects[order[x]].bottom; y++) {
      const i = order[x], j = order[y];
      if (leaves[i].contains(leaves[j]) || leaves[j].contains(leaves[i])) continue;
      if (hit(rects[i], rects[j], 3)) add("text overlaps text", sig(leaves[i]) + " ✕ " + sig(leaves[j]));
    }

  // previews (phones, browser frames, images) covering page text
  const shots = all.filter((e) => e.matches(".dv-thumb, .dv-root, img") && !e.parentElement.closest(".dv-root") && !fixed(e) && visible(e));
  for (const s of shots) {
    const sr = s.getBoundingClientRect();
    leaves.forEach((t, i) => {
      if (s.contains(t) || t.contains(s) || !hit(sr, rects[i], 4)) return;
      // only a problem when the preview is actually painted on top of the text
      const r = rects[i], cx = (Math.max(r.left, sr.left) + Math.min(r.right, sr.right)) / 2, cy = (Math.max(r.top, sr.top) + Math.min(r.bottom, sr.bottom)) / 2;
      if (cy < 0 || cy > innerHeight) { t.scrollIntoView({ block: "center" }); }
      const r2 = t.getBoundingClientRect(), s2 = s.getBoundingClientRect();
      const pe = t.style.pointerEvents; t.style.pointerEvents = "auto"; // badges often ignore the mouse; still test what's painted
      const top = document.elementFromPoint((Math.max(r2.left, s2.left) + Math.min(r2.right, s2.right)) / 2, (Math.max(r2.top, s2.top) + Math.min(r2.bottom, s2.bottom)) / 2);
      t.style.pointerEvents = pe;
      if (top && !t.contains(top) && s.contains(top)) add("preview covers text", sig(s) + " over " + sig(t));
    });
  }

  // something sticking out of its card
  const cardLike = /(^|[\s-])(card|panel|tile|box|sheet|pick|row)([\s-]|$)/;
  for (const e of all) {
    if (fixed(e) || !visible(e) || e.closest(".dv-root") && !e.matches(".dv-root")) continue;
    const r = e.getBoundingClientRect();
    for (let p = e.parentElement, d = 0; p && d < 6; p = p.parentElement, d++) {
      const cls = typeof p.className === "string" ? p.className : "";
      if (!cardLike.test(cls)) continue;
      const cs = getComputedStyle(p);
      if (cs.overflow !== "visible" || cs.overflowX !== "visible") break;
      const pr = p.getBoundingClientRect();
      const over = Math.max(pr.left - r.left, r.right - pr.right, pr.top - r.top, r.bottom - pr.bottom);
      if (over > 6 && getComputedStyle(e).position !== "absolute") add("sticks out of its card", sig(e) + " by " + Math.round(over) + "px from " + sig(p));
      break;
    }
  }

  // cut-off text that wasn't meant to be (no ellipsis/clamp)
  for (const e of leaves) {
    const cs = getComputedStyle(e);
    const meant = cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none" && cs.webkitLineClamp;
    if (meant) continue;
    if (e.scrollWidth > e.clientWidth + 2 && cs.overflowX !== "visible" && e.clientWidth > 0) add("text cut off", sig(e));
    const inScroller = (() => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true; return false; })();
    if (!inScroller && e.getBoundingClientRect().right > innerWidth + 1) add("text off screen", sig(e));
  }

  // lone tile on the last row of a 2-column grid
  for (const g of all) {
    if (inKit(g) || !visible(g)) continue;
    const cs = getComputedStyle(g);
    if (cs.display !== "grid") continue;
    const cols = cs.gridTemplateColumns.split(" ").filter(Boolean).length;
    const kids = [...g.children].filter(visible);
    if (cols === 2 && kids.length >= 3 && kids.length % 2 === 1) {
      const last = kids[kids.length - 1].getBoundingClientRect(), prev = kids[kids.length - 2].getBoundingClientRect();
      if (last.top > prev.bottom - 2 && last.width < g.clientWidth * 0.7) add("lone tile on last row", sig(g));
    }
  }

  // broken images, leaked values
  for (const img of document.images) if (img.complete && img.naturalWidth === 0 && visible(img)) add("broken image", img.src.slice(0, 80));
  const text = document.body.innerText;
  for (const bad of ["undefined", "NaN", "[object Object]"]) if (new RegExp("\\b" + bad.replace(/[\[\]]/g, "\\$&") + "\\b").test(text)) add("leaked value", bad);
  return out;
})()`;

const profile = mkdtempSync(join(tmpdir(), "kk-pages-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
let target;
for (let k = 0; k < 50 && !target; k++) {
  await sleep(200);
  try {
    target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page");
  } catch {}
}
if (!target) throw new Error("Chrome did not start");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0;
const waiting = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => {
  const m = await Promise.race([send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }), sleep(90000).then(() => ({ result: { result: { value: [["audit timed out", "page took over 90s to check"]] } } }))]);
  if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? "eval failed");
  return m.result?.result?.value;
};
const go = async (hash) => {
  await send("Page.navigate", { url: BASE + hash });
  await sleep(1800);
  await evaluate(`(async () => { for (const u of performance.getEntriesByType('resource').map(e => e.name).filter(n => /deps\\/motion_react/.test(n))) { const m = await import(u); if (m.MotionGlobalConfig) m.MotionGlobalConfig.skipAnimations = true; } return 1; })()`);
  await sleep(300);
};

await send("Page.enable");
const rows = [];
for (const w of WIDTHS) {
  await send("Emulation.setDeviceMetricsOverride", { width: w.width, height: w.height, deviceScaleFactor: 1, mobile: w.mobile });
  const pages = [...ROUTES];
  for (const hash of pages) {
    await go(hash);
    for (const [kind, what] of await evaluate(CHECK)) rows.push([w.name, hash, kind, what]);
    process.stdout.write(`${w.name} ${hash} · ${rows.length} issues\n`);
  }
  // the Studio: remix the first kit and visit every step
  await go("#/app/gst-billing");
  const started = await evaluate(`(() => { const b = [...document.querySelectorAll('button,a')].find(b => /make it mine/i.test(b.textContent)); b?.click(); return !!b; })()`);
  await sleep(1500);
  if (started) {
    const steps = await evaluate(`document.querySelectorAll('.rail-step').length`);
    for (let i = 0; i < steps; i++) {
      const name = await evaluate(`(() => { const s = document.querySelectorAll('.rail-step')[${i}]; s.click(); return s.textContent.trim().replace(/\\s+/g,' ').slice(0,20); })()`);
      await sleep(900);
      for (const [kind, what] of await evaluate(CHECK)) rows.push([w.name, "studio · " + name, kind, what]);
    }
  } else rows.push([w.name, "studio", "couldn't open", "no Make it mine button"]);
  process.stdout.write(`\r${w.name} done · ${rows.length} issues   `);
}
console.log("\n");
for (const r of rows) console.log(r.join(" | "));
console.log(rows.length ? `\n${rows.length} issue(s) found` : "✅ No UI issues found");
ws.close();
chrome.kill();
rmSync(profile, { recursive: true, force: true });
process.exit(rows.length ? 1 : 0);
