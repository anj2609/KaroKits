/**
 * Runs scripts/ui-audit.js against every kit in a headless Chrome, so it isn't slowed down
 * by a hidden or background browser tab. Needs the dev server running (npm run dev, port 5180).
 *   node scripts/ui-audit-run.mjs            → all kits
 *   node scripts/ui-audit-run.mjs salon-spa-booking bike-taxi-auto-app
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.PORTAL_URL ?? "http://localhost:5180/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(new URL("../catalog", import.meta.url)).filter((d) => !d.startsWith("."));

const profile = mkdtempSync(join(tmpdir(), "kk-audit-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1280,900", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const m = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? "eval failed");
  return m.result?.result?.value;
};

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: BASE + "#/" });
await sleep(3000);
await evaluate(`(async () => {
  for (const u of performance.getEntriesByType('resource').map(e => e.name).filter(n => /deps\\/motion_react/.test(n))) {
    const m = await import(u); if (m.MotionGlobalConfig) m.MotionGlobalConfig.skipAnimations = true;
  }
  window.__a = await import('/scripts/ui-audit.js');
  return true;
})()`);

const all = [];
const t0 = Date.now();
for (const [i, id] of ids.entries()) {
  const found = await evaluate(`window.__a.auditKit(${JSON.stringify(id)})`);
  all.push(...found);
  process.stdout.write(`\r${i + 1}/${ids.length} kits · ${all.length} issues · ${Math.round((Date.now() - t0) / 1000)}s   `);
}
console.log("\n");
for (const row of all) console.log(row.join(" | "));
console.log(all.length ? `\n${all.length} issue(s) found` : "✅ No UI issues found");

ws.close();
chrome.kill();
rmSync(profile, { recursive: true, force: true });
process.exit(all.length ? 1 : 0);
