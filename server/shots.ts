import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromePath } from "../scripts/chrome-path.mjs";
import type { Release } from "./db.ts";
import { decodePng, encodePng, pngSize, resizeSquare } from "./png.ts";
import { DATA_DIR, PORTAL_ROOT, StepError, sleep, type Log } from "./util.ts";

/**
 * Store screenshots, taken by a headless Chrome from the portal's #/shot page: the client's app
 * exactly as they finished it in the Studio, drawn full screen at each store's required size.
 *
 *   App Store  1290×2796  (iPhone 6.7"/6.9", the one size Apple requires for iPhone-only apps)
 *   Google Play 1080×2160 phone screenshots (Play allows at most 2:1) and the 1024×500 feature graphic
 */

export interface ShotSet {
  iphone: string[];
  play: string[];
  graphic?: string;
}

/** CSS size × scale = the exact pixel size each store asks for */
const SIZES = {
  iphone: { width: 430, height: 932, scale: 3 },
  play: { width: 360, height: 720, scale: 3 },
  graphic: { width: 1024, height: 500, scale: 1 },
} as const;

/** At most this many screens (Apple allows 10, Play 8) */
const MAX_SHOTS = 6;

/** The portal the shot page is served from: the dev server if it's running, otherwise this server's own build */
async function portalUrl(ownPort: number): Promise<string> {
  if (process.env.KK_PORTAL_URL) return process.env.KK_PORTAL_URL.replace(/\/?$/, "/");
  try {
    const r = await fetch("http://localhost:5180/", { signal: AbortSignal.timeout(1500) });
    if (r.ok) return "http://localhost:5180/";
  } catch {
    /* not running */
  }
  if (existsSync(resolve(PORTAL_ROOT, "dist/index.html"))) return `http://127.0.0.1:${ownPort}/`;
  throw new StepError("Screenshots need the portal: run npm run dev, or npm run build so this server can serve it.");
}

function freePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => ok(port));
    });
  });
}

/** A tiny Chrome DevTools Protocol client (Node 22 has WebSocket built in) */
async function openChrome(log: Log) {
  let bin: string;
  try {
    bin = chromePath();
  } catch (e) {
    throw new StepError(`${(e as Error).message} Chrome takes the store screenshots.`);
  }
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), "kk-shots-"));
  const chrome = spawn(bin, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
  const close = () => {
    chrome.kill();
    // Chrome may still be writing its cache for a moment
    setTimeout(() => rmSync(profile, { recursive: true, force: true }), 1500);
  };
  try {
    let target: { webSocketDebuggerUrl: string } | undefined;
    for (let k = 0; k < 60 && !target; k++) {
      await sleep(200);
      try {
        const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
        target = list.find((t) => t.type === "page");
      } catch {
        /* still starting */
      }
    }
    if (!target) throw new StepError("Chrome didn't start for the screenshots");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, fail) => {
      ws.addEventListener("open", ok, { once: true });
      ws.addEventListener("error", fail, { once: true });
    });
    let seq = 0;
    const waiting = new Map<number, (m: { result?: Record<string, unknown>; error?: { message: string } }) => void>();
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)!(m);
        waiting.delete(m.id);
      }
    });
    const send = async (method: string, params: Record<string, unknown> = {}) => {
      const m = await new Promise<{ result?: Record<string, unknown>; error?: { message: string } }>((ok) => {
        const id = ++seq;
        waiting.set(id, ok);
        ws.send(JSON.stringify({ id, method, params }));
      });
      if (m.error) throw new Error(`${method}: ${m.error.message}`);
      return m.result ?? {};
    };
    const evaluate = async <T>(expression: string): Promise<T> => {
      const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as { result?: { value?: T } };
      return r.result?.value as T;
    };
    log("Chrome started for the store screenshots");
    return {
      send,
      evaluate,
      close: () => {
        ws.close();
        close();
      },
    };
  } catch (e) {
    close();
    throw e;
  }
}

type Chrome = Awaited<ReturnType<typeof openChrome>>;

/** Open the shot page and wait until it says it's drawn (images and fonts loaded) */
async function shoot(c: Chrome, url: string, size: { width: number; height: number; scale: number }, file: string) {
  await c.send("Emulation.setDeviceMetricsOverride", { width: size.width, height: size.height, deviceScaleFactor: size.scale, mobile: false });
  // a fresh page each time: only the #fragment differs between shots, which wouldn't reload the app
  await c.send("Page.navigate", { url: "about:blank" });
  await c.send("Page.navigate", { url });
  let state: string | undefined;
  for (let k = 0; k < 100; k++) {
    await sleep(200);
    state = await c.evaluate<string | undefined>("window.__shotReady === true ? 'ready' : window.__shotError").catch(() => undefined);
    if (state) break;
  }
  if (state !== "ready") throw new StepError(state ? `Screenshot page: ${state}` : `The screenshot page didn't finish drawing (${url})`);
  const shot = (await c.send("Page.captureScreenshot", { format: "png" })) as { data: string };
  const png = Buffer.from(shot.data, "base64");
  const got = pngSize(png);
  const want = { width: size.width * size.scale, height: size.height * size.scale };
  if (!got || got.width !== want.width || got.height !== want.height) throw new StepError(`A screenshot came out ${got?.width}×${got?.height}, not ${want.width}×${want.height}`);
  // stores reject PNGs with an alpha channel in some places; keep plain RGB like the icon
  writeFileSync(file, encodePng(decodePng(png)));
}

/** Screens worth showing, as the shot page lists them (the app's own order, sign-up/log-in left out) */
async function listScreens(c: Chrome, base: string, releaseId: string): Promise<{ id: string; name: string }[]> {
  await c.send("Emulation.setDeviceMetricsOverride", { width: SIZES.iphone.width, height: SIZES.iphone.height, deviceScaleFactor: 1, mobile: false });
  await c.send("Page.navigate", { url: `${base}#/shot/${releaseId}?kind=list` });
  for (let k = 0; k < 75; k++) {
    await sleep(200);
    const r = await c.evaluate<{ id: string; name: string }[] | string | undefined>("window.__shotScreens ?? window.__shotError").catch(() => undefined);
    if (typeof r === "string") throw new StepError(`Screenshot page: ${r}`);
    if (r) return r.slice(0, MAX_SHOTS);
  }
  throw new StepError("The screenshot page didn't load. Is the portal running (npm run dev)?");
}

export async function captureShots(r: Release, stores: ("play" | "appstore")[], ownPort: number, log: Log): Promise<ShotSet> {
  if (!r.shotProject) throw new StepError("This release was started by an older portal without the app's screens. Start a new release to capture screenshots.");
  const base = await portalUrl(ownPort);
  const dir = resolve(DATA_DIR, "artifacts", r.id, "shots");
  mkdirSync(dir, { recursive: true });
  const c = await openChrome(log);
  try {
    const screens = await listScreens(c, base, r.id);
    if (!screens.length) throw new StepError("The app has no screens to show in the store");
    const out: ShotSet = { iphone: [], play: [] };
    for (const [i, s] of screens.entries()) {
      const url = (kind: string) => `${base}#/shot/${r.id}?kind=${kind}&screen=${encodeURIComponent(s.id)}`;
      if (stores.includes("appstore")) {
        const f = resolve(dir, `iphone-${i + 1}.png`);
        await shoot(c, url("phone"), SIZES.iphone, f);
        out.iphone.push(f);
      }
      if (stores.includes("play")) {
        const f = resolve(dir, `play-${i + 1}.png`);
        await shoot(c, url("phone"), SIZES.play, f);
        out.play.push(f);
      }
      log(`Screenshot ${i + 1}: ${s.name}`);
    }
    if (stores.includes("play")) {
      out.graphic = resolve(dir, "feature-graphic.png");
      await shoot(c, `${base}#/shot/${r.id}?kind=graphic`, SIZES.graphic, out.graphic);
      log("Feature graphic 1024×500");
    }
    return out;
  } finally {
    c.close();
  }
}

/** The 512×512 Play listing icon, from the 1024 master the portal drew */
export function playIcon(master: string): Buffer | undefined {
  if (!existsSync(master)) return undefined;
  return encodePng(resizeSquare(decodePng(readFileSync(master)), 512));
}
