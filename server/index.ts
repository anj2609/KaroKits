import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import { AiError, aiSource, askClaude, forgetAiKey, saveAiKey, type PromptBody } from "./ai.ts";
import { checkKeyShape, verifyAppStore, type AscKey } from "./appstore.ts";
import { resolveSource } from "./build.ts";
import { db, newId, recoverInterrupted, save, type Connection, type Release, type StoreId } from "./db.ts";
import { enqueue, newRun, secretsFor, startReviewWatcher } from "./jobs.ts";
import { parseServiceAccount, verifyPlay } from "./play.ts";
import { deleteSecret, putSecret } from "./vault.ts";
import { APP_ID_RE, PORTAL_ROOT, StepError } from "./util.ts";

/**
 * Karo Kits publishing server. Local only (127.0.0.1): it holds store credentials and runs
 * Flutter/Xcode builds on this Mac. The portal reaches it through the Vite proxy at /api.
 */

const PORT = Number(process.env.KK_PORT ?? 8787);
const HOST = process.env.KK_HOST ?? "127.0.0.1";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson<T>(req: IncomingMessage, limit = 5_000_000): Promise<T> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, "Request too large");
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as T;
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
}

const has = (cmd: string) => {
  try {
    execFileSync("/usr/bin/which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
const TOOLS = { flutter: has(process.env.KK_FLUTTER ?? "flutter"), xcode: has("xcodebuild"), java: has("keytool") && has("jarsigner") };

const publicConn = (c: Connection) => c;
const publicRelease = (r: Release) => ({
  ...r,
  blueprint: undefined,
  source: undefined,
  runs: r.runs.map((run) => ({ ...run, artifact: undefined, hasArtifact: !!run.artifact && existsSync(run.artifact), log: run.log.slice(-200) })),
});

/* ------------------------------------------------------------------ */
/* Connections                                                          */
/* ------------------------------------------------------------------ */

async function addConnection(body: { store?: StoreId; serviceAccountJson?: string; issuerId?: string; keyId?: string; privateKey?: string; teamId?: string; appId?: string }) {
  if (body.store === "play") {
    const sa = parseServiceAccount(body.serviceAccountJson ?? "");
    const check = await verifyPlay(sa, body.appId || undefined);
    const existing = db.connections.find((c) => c.store === "play" && c.label === sa.client_email);
    const conn: Connection = existing ?? { id: newId(), store: "play", label: sa.client_email, details: { email: sa.client_email }, createdAt: Date.now(), verifiedAt: 0 };
    conn.verifiedAt = Date.now();
    putSecret(`conn-${conn.id}`, JSON.stringify({ client_email: sa.client_email, private_key: sa.private_key, token_uri: sa.token_uri }));
    if (!existing) db.connections.push(conn);
    save(true);
    return { connection: publicConn(conn), check };
  }
  if (body.store === "appstore") {
    const key = checkKeyShape(body);
    const check = await verifyAppStore(key, body.appId || undefined);
    const existing = db.connections.find((c) => c.store === "appstore" && c.details.keyId === key.keyId);
    const conn: Connection = existing ?? { id: newId(), store: "appstore", label: `API key ${key.keyId}`, details: {}, createdAt: Date.now(), verifiedAt: 0 };
    conn.details = { issuerId: key.issuerId, keyId: key.keyId, teamId: key.teamId };
    conn.verifiedAt = Date.now();
    putSecret(`conn-${conn.id}`, JSON.stringify(key));
    if (!existing) db.connections.push(conn);
    save(true);
    return { connection: publicConn(conn), check };
  }
  throw new HttpError(400, "store must be play or appstore");
}

/** Is this app id already set up in the store? Tells the portal whether the first release is a manual one */
async function checkApp(conn: Connection, appId: string) {
  const secret = secretsFor(conn.id);
  if (!secret) throw new HttpError(409, "This connection's key is missing; connect the account again");
  return conn.store === "play" ? verifyPlay(JSON.parse(secret), appId) : verifyAppStore(JSON.parse(secret) as AscKey, appId);
}

/* ------------------------------------------------------------------ */
/* Releases                                                             */
/* ------------------------------------------------------------------ */

interface ReleaseBody {
  projectId?: string;
  appId?: string;
  version?: string;
  blueprint?: { kit?: { id?: string; source?: string | null }; app?: { name?: string } };
  stores?: { store: StoreId; connectionId: string; track?: string }[];
}

function pubspecVersion(source: string) {
  const m = readFileSync(resolve(source, "pubspec.yaml"), "utf8").match(/^version:\s*([0-9]+\.[0-9]+\.[0-9]+)/m);
  return m?.[1] ?? "1.0.0";
}

function createRelease(body: ReleaseBody): Release {
  const bp = body.blueprint;
  if (!body.projectId || !bp) throw new HttpError(400, "projectId and blueprint are required");
  if (!bp.kit?.source) throw new HttpError(422, "This kit has no app code yet, so there's nothing to build. Kits with a Flutter project (a `source` folder in app.json) can be published.");
  const source = resolveSource(bp.kit.source, PORTAL_ROOT);
  const appId = (body.appId ?? "").trim();
  if (!APP_ID_RE.test(appId)) throw new HttpError(400, "App ID must look like com.yourbusiness.app (letters and digits, at least one dot)");
  const appName = (bp.app?.name ?? "").trim();
  if (!appName) throw new HttpError(400, "The app needs a name");
  const version = (body.version ?? "").trim() || pubspecVersion(source);
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new HttpError(400, "Version must look like 1.0.0");
  const stores = body.stores ?? [];
  if (!stores.length) throw new HttpError(400, "Pick at least one store");
  for (const s of stores) {
    const c = db.connections.find((x) => x.id === s.connectionId);
    if (!c || c.store !== s.store) throw new HttpError(400, `Connect a ${s.store === "play" ? "Google Play" : "App Store"} account first`);
    if (s.store === "play" && s.track && !["internal", "alpha", "beta", "production"].includes(s.track)) throw new HttpError(400, "Unknown Play track");
  }
  if (stores.some((s) => s.store === "appstore") && process.platform !== "darwin") throw new HttpError(422, "iPhone builds need this server to run on a Mac with Xcode");
  const busy = db.releases.find((r) => r.projectId === body.projectId && r.runs.some((x) => x.state === "queued" || x.state === "running"));
  if (busy) throw new HttpError(409, "A release for this app is already running");

  const release: Release = {
    id: newId(),
    projectId: body.projectId,
    appName,
    appId,
    kitId: bp.kit.id ?? "",
    source,
    version,
    blueprint: bp as Record<string, unknown>,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    runs: stores.map((s) => newRun(s.store, s.connectionId, s.track)),
  };
  db.releases.push(release);
  save(true);
  enqueue(release);
  return release;
}

/* ------------------------------------------------------------------ */
/* Routing                                                              */
/* ------------------------------------------------------------------ */

async function api(req: IncomingMessage, res: ServerResponse, path: string, url: URL) {
  // Browsers can't add a custom header cross-site without a CORS preflight, which we never allow:
  // so other websites open in the same browser can't drive this server.
  if (req.headers["x-karo-kits"] !== "1") throw new HttpError(403, "Missing X-Karo-Kits header");
  const origin = req.headers.origin;
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) throw new HttpError(403, "Origin not allowed");

  const m = req.method ?? "GET";
  let p: RegExpMatchArray | null;

  if (m === "GET" && path === "/api/health") return send(res, 200, { ok: true, tools: TOOLS, platform: process.platform });

  if (m === "GET" && path === "/api/ai") return send(res, 200, { source: aiSource() });
  if (m === "POST" && path === "/api/ai/key") {
    const { key } = await readJson<{ key?: string }>(req, 10_000);
    try {
      saveAiKey(key ?? "");
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
    return send(res, 200, { source: aiSource() });
  }
  if (m === "DELETE" && path === "/api/ai/key") {
    forgetAiKey();
    return send(res, 200, { source: aiSource() });
  }
  if (m === "POST" && path === "/api/prompt") {
    try {
      return send(res, 200, await askClaude(await readJson<PromptBody>(req, 2_000_000)));
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(e.status, e.message);
      throw e;
    }
  }

  if (m === "GET" && path === "/api/connections") return send(res, 200, db.connections.map(publicConn));
  if (m === "POST" && path === "/api/connections") return send(res, 200, await addConnection(await readJson(req)));
  if (m === "DELETE" && (p = path.match(/^\/api\/connections\/([a-z0-9]+)$/))) {
    const i = db.connections.findIndex((c) => c.id === p![1]);
    if (i < 0) throw new HttpError(404, "No such connection");
    deleteSecret(`conn-${p[1]}`);
    db.connections.splice(i, 1);
    save(true);
    return send(res, 200, { ok: true });
  }
  if (m === "POST" && (p = path.match(/^\/api\/connections\/([a-z0-9]+)\/check$/))) {
    const c = db.connections.find((x) => x.id === p![1]);
    if (!c) throw new HttpError(404, "No such connection");
    const { appId } = await readJson<{ appId?: string }>(req);
    if (!appId || !APP_ID_RE.test(appId)) throw new HttpError(400, "Give a valid app ID");
    return send(res, 200, await checkApp(c, appId));
  }

  if (m === "GET" && path === "/api/releases") {
    const projectId = url.searchParams.get("projectId");
    return send(res, 200, db.releases.filter((r) => !projectId || r.projectId === projectId).sort((a, b) => b.createdAt - a.createdAt).map(publicRelease));
  }
  if (m === "POST" && path === "/api/releases") return send(res, 201, publicRelease(createRelease(await readJson(req))));
  if (m === "GET" && (p = path.match(/^\/api\/releases\/([a-z0-9]+)$/))) {
    const r = db.releases.find((x) => x.id === p![1]);
    if (!r) throw new HttpError(404, "No such release");
    return send(res, 200, publicRelease(r));
  }
  if (m === "GET" && (p = path.match(/^\/api\/releases\/([a-z0-9]+)\/artifact\/(play|appstore)$/))) {
    const r = db.releases.find((x) => x.id === p![1]);
    const file = r?.runs.find((x) => x.store === p![2])?.artifact;
    if (!file || !existsSync(file)) throw new HttpError(404, "No build file for this release");
    res.writeHead(200, { "content-type": "application/octet-stream", "content-length": statSync(file).size, "content-disposition": `attachment; filename="${file.split("/").pop()}"` });
    createReadStream(file).pipe(res);
    return;
  }
  throw new HttpError(404, "Not found");
}

/** In production the same server also hosts the built portal (dist/) */
const DIST = resolve(PORTAL_ROOT, "dist");
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2" };
function staticFile(res: ServerResponse, path: string) {
  let file = resolve(DIST, `.${decodeURIComponent(path)}`);
  if (!file.startsWith(DIST + sep) && file !== DIST) return send(res, 404, { error: "Not found" });
  if (!existsSync(file) || statSync(file).isDirectory()) file = resolve(DIST, "index.html");
  if (!existsSync(file)) return send(res, 404, { error: "Build the portal first: npm run build" });
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) await api(req, res, url.pathname, url);
    else staticFile(res, url.pathname);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : e instanceof StepError ? 422 : 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) send(res, status, { error: (e as Error).message, needsAction: e instanceof StepError ? e.needsAction : undefined });
  }
});

recoverInterrupted();
startReviewWatcher();
server.listen(PORT, HOST, () => {
  console.log(`Karo Kits publishing server on http://${HOST}:${PORT}  (flutter ${TOOLS.flutter ? "✓" : "✗"}, xcode ${TOOLS.xcode ? "✓" : "✗"}, java ${TOOLS.java ? "✓" : "✗"})`);
});
