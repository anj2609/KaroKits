import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DATA_DIR } from "./util.ts";

export type StoreId = "play" | "appstore";

/** A verified store account. Secrets live in the vault under `conn-<id>`; this record holds only public details. */
export interface Connection {
  id: string;
  store: StoreId;
  /** What people see: the service account email, or the App Store Connect key id */
  label: string;
  /** Play: service account email. App Store: issuer id, key id, team id. */
  details: Record<string, string>;
  createdAt: number;
  verifiedAt: number;
}

export type StepState = "waiting" | "running" | "done" | "failed" | "needs-action" | "skipped";

export interface Step {
  id: string;
  label: string;
  state: StepState;
  detail?: string;
  startedAt?: number;
  endedAt?: number;
}

/** One thing the client does once in the store's own console; the tracker shows these as a checklist */
export interface ChecklistItem {
  id: string;
  label: string;
  detail?: string;
  /** Where to do it */
  url?: string;
  /** Already handled (by us or by the client) */
  done: boolean;
}

/** Why a run is waiting on the client; the follow-up watcher knows how to resume each one */
export type Blocker = "play-app-missing" | "play-draft" | "apple-app-missing" | "apple-submit";

export interface StoreRun {
  store: StoreId;
  connectionId: string;
  state: "queued" | "running" | "done" | "failed" | "needs-action";
  steps: Step[];
  /** Plain-language result or the reason it stopped */
  message?: string;
  /** Android versionCode / iOS build number used for this release */
  buildNumber?: number;
  /** Signed .aab or the .ipa, kept so a first release can be uploaded by hand */
  artifact?: string;
  /** Play track the release went to */
  track?: string;
  /** App Store version id, for following the review */
  versionId?: string;
  /** Live review state from the store, refreshed in the background */
  review?: { state: string; label: string; live: boolean; checkedAt: number };
  /** What's waiting on the client, and the one-time console steps that clear it */
  blocker?: Blocker;
  checklist?: ChecklistItem[];
  /** When the watcher last looked whether the blocker is cleared */
  recheckedAt?: number;
  /** App Store: the app record and processed build, so a blocked submission can resume without rebuilding */
  appleAppId?: string;
  buildId?: string;
  log: string[];
}

export interface Release {
  id: string;
  projectId: string;
  appName: string;
  appId: string;
  kitId: string;
  /** Kit source folder, absolute */
  source: string;
  /** Marketing version, e.g. 1.0.0 */
  version: string;
  blueprint: Record<string, unknown>;
  /** The portal project, so the screenshot page can draw the app exactly as the client finished it */
  shotProject?: Record<string, unknown>;
  /** Store screenshots captured for this release (absolute PNG paths) */
  shots?: { iphone: string[]; play: string[]; graphic?: string };
  createdAt: number;
  updatedAt: number;
  runs: StoreRun[];
}

interface Data {
  connections: Connection[];
  releases: Release[];
}

const FILE = resolve(DATA_DIR, "db.json");
let data: Data = load();

function load(): Data {
  if (!existsSync(FILE)) return { connections: [], releases: [] };
  return JSON.parse(readFileSync(FILE, "utf8")) as Data;
}

let pending: NodeJS.Timeout | null = null;
/** Writes are batched a little (build logs update often) and replace the file atomically */
export function save(now = false) {
  const write = () => {
    pending = null;
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 1));
    renameSync(`${FILE}.tmp`, FILE);
  };
  if (now) {
    if (pending) clearTimeout(pending);
    write();
  } else if (!pending) pending = setTimeout(write, 250);
}

export const db = {
  get connections() {
    return data.connections;
  },
  get releases() {
    return data.releases;
  },
};

/** A release that was mid-build when the server stopped can't be resumed: mark it failed so it can be run again */
export function recoverInterrupted() {
  for (const r of data.releases) {
    for (const run of r.runs) {
      if (run.state === "running" || run.state === "queued") {
        run.state = "failed";
        run.message = "The publishing server stopped before this finished. Start the release again.";
        for (const s of run.steps) if (s.state === "running") s.state = "failed";
      }
    }
  }
  save(true);
}

export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
