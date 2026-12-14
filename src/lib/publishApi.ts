/**
 * Talks to the publishing server (server/index.ts, `npm run server`) through the /api proxy.
 * Store keys go to the server once and never come back to the browser.
 */

export type StoreId = "play" | "appstore";

export interface Connection {
  id: string;
  store: StoreId;
  label: string;
  details: Record<string, string>;
  verifiedAt: number;
}

export interface StoreCheck {
  appFound?: boolean;
  message: string;
}

export type StepState = "waiting" | "running" | "done" | "failed" | "needs-action" | "skipped";

export interface ReleaseRun {
  store: StoreId;
  state: "queued" | "running" | "done" | "failed" | "needs-action";
  steps: { id: string; label: string; state: StepState; detail?: string; startedAt?: number; endedAt?: number }[];
  message?: string;
  buildNumber?: number;
  track?: string;
  review?: { state: string; label: string; live: boolean; checkedAt: number };
  /** What's waiting on the client, and the one-time console steps that clear it */
  blocker?: string;
  checklist?: ChecklistItem[];
  recheckedAt?: number;
  hasArtifact: boolean;
  log: string[];
}

export interface ChecklistItem {
  id: string;
  label: string;
  detail?: string;
  url?: string;
  done: boolean;
}

export interface Release {
  id: string;
  projectId: string;
  appName: string;
  appId: string;
  version: string;
  createdAt: number;
  updatedAt: number;
  shotCount?: { iphone: number; play: number };
  runs: ReleaseRun[];
}

export class ApiError extends Error {
  status: number;
  /** The server is not running (or the proxy can't reach it) */
  offline: boolean;
  constructor(status: number, message: string, offline = false) {
    super(message);
    this.status = status;
    this.offline = offline;
  }
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { "x-karo-kits": "1", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, OFFLINE, true);
  }
  const text = await res.text();
  let json: { error?: string } = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    // the Vite proxy answers 500/502 with plain text when the server is down
    throw new ApiError(res.status, OFFLINE, true);
  }
  // the dev proxy answers 502–504 with an empty body when the publishing server is off
  if (!res.ok && !json.error && res.status >= 502) throw new ApiError(res.status, OFFLINE, true);
  if (!res.ok) throw new ApiError(res.status, json.error ?? `Error ${res.status}`, res.status >= 502);
  return json as T;
}

export const OFFLINE = "The publishing server isn't running on this computer, so nothing can be uploaded yet. Restart the portal with npm run dev (it starts the server too), or run npm run server.";

export const publishApi = {
  health: () => call<{ ok: boolean; tools: { flutter: boolean; xcode: boolean; java: boolean } }>("GET", "/health"),
  connections: () => call<Connection[]>("GET", "/connections"),
  connectPlay: (serviceAccountJson: string, appId?: string) => call<{ connection: Connection; check: StoreCheck }>("POST", "/connections", { store: "play", serviceAccountJson, appId }),
  connectAppStore: (k: { issuerId: string; keyId: string; teamId: string; privateKey: string }, appId?: string) =>
    call<{ connection: Connection; check: StoreCheck }>("POST", "/connections", { store: "appstore", ...k, appId }),
  checkApp: (connectionId: string, appId: string) => call<StoreCheck>("POST", `/connections/${connectionId}/check`, { appId }),
  createRelease: (body: { projectId: string; appId: string; version?: string; blueprint: unknown; stores: { store: StoreId; connectionId: string; track?: string }[]; icon?: string; project?: unknown }) =>
    call<Release>("POST", "/releases", body),
  /** Look now whether the store step a release waits on is done (the server also looks every 10–15 minutes) */
  recheck: (releaseId: string, store: StoreId) => call<{ message: string; release: Release }>("POST", `/releases/${releaseId}/recheck/${store}`),
  tick: (releaseId: string, store: StoreId, item: string, done: boolean) => call<Release>("POST", `/releases/${releaseId}/checklist/${store}`, { item, done }),
  uploadKey: (appId: string) => call<{ exists: boolean; sha1?: string; sha256?: string }>("GET", `/keystores/${encodeURIComponent(appId)}`),
  importUploadKey: (b: { appId: string; keystore: string; storePassword: string; alias?: string; keyPassword?: string; replace?: boolean }) =>
    call<{ alias: string; sha1?: string; sha256?: string }>("POST", "/keystores", b),
  releases: (projectId: string) => call<Release[]>("GET", `/releases?projectId=${encodeURIComponent(projectId)}`),

  /** Download the signed build (the server needs the header, so a plain link won't do) */
  async downloadArtifact(releaseId: string, store: StoreId) {
    const res = await fetch(`/api/releases/${releaseId}/artifact/${store}`, { headers: { "x-karo-kits": "1" } });
    if (!res.ok) throw new ApiError(res.status, "The build file isn't available");
    const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `${store}-build`;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

/** A default app id from the app name: com.towneats.app */
export function defaultAppId(name: string) {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/^[0-9]+/, "") || "myapp";
  return `com.${s}.app`;
}

export const APP_ID_RE = /^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/;
