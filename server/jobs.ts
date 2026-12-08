import { ensureBundleId, findApp, nextBuildNumber, submitForReview, versionState, waitForProcessing, type AscKey } from "./appstore.ts";
import { buildAndUploadIos, buildAndroid, cleanWorkspace, signAndroid, type BuildInput } from "./build.ts";
import { db, save, type Release, type Step, type StoreRun } from "./db.ts";
import { nextVersionCode, publishBundle, verifyPlay, type PlayListing, type ServiceAccount } from "./play.ts";
import { getSecret } from "./vault.ts";
import { StepError } from "./util.ts";

/**
 * Runs releases one store at a time (builds are heavy; this Mac does them all).
 * Each store run is a list of steps the portal shows as the release tracker.
 */

const PLAY_STEPS: [string, string][] = [
  ["check", "Checking your Play Console"],
  ["build", "Building the Android app"],
  ["sign", "Signing with your upload key"],
  ["upload", "Uploading to Google Play"],
  ["review", "Google review"],
];
const IOS_STEPS: [string, string][] = [
  ["check", "Checking App Store Connect"],
  ["build", "Building and signing the iPhone app"],
  ["upload", "Uploading to App Store Connect"],
  ["processing", "Apple processing the build"],
  ["submit", "Submitting for App Review"],
  ["review", "App Review"],
];

export function newRun(store: "play" | "appstore", connectionId: string, track?: string): StoreRun {
  const steps = (store === "play" ? PLAY_STEPS : IOS_STEPS).map(([id, label]): Step => ({ id, label, state: "waiting" }));
  return { store, connectionId, state: "queued", steps, log: [], ...(store === "play" ? { track: track ?? "internal" } : {}) };
}

export function secretsFor(connectionId: string): string | undefined {
  return getSecret(`conn-${connectionId}`);
}

const queue: { release: Release; run: StoreRun }[] = [];
let busy = false;

export function enqueue(release: Release) {
  for (const run of release.runs) queue.push({ release, run });
  void pump();
}

async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (queue.length) {
      const { release, run } = queue.shift()!;
      await execute(release, run);
      if (!queue.some((q) => q.release.id === release.id)) cleanWorkspace(release.id);
    }
  } finally {
    busy = false;
  }
}

async function execute(r: Release, run: StoreRun) {
  run.state = "running";
  const log = (line: string) => {
    run.log.push(`${new Date().toISOString().slice(11, 19)} ${line}`);
    if (run.log.length > 600) run.log.splice(0, run.log.length - 600);
    r.updatedAt = Date.now();
    save();
  };
  const step = async <T>(id: string, fn: () => Promise<T>, detail?: (v: T) => string | undefined): Promise<T> => {
    const s = run.steps.find((x) => x.id === id)!;
    s.state = "running";
    s.startedAt = Date.now();
    save();
    try {
      const v = await fn();
      s.state = "done";
      s.detail = detail?.(v) ?? s.detail;
      return v;
    } catch (e) {
      s.state = e instanceof StepError && e.needsAction ? "needs-action" : "failed";
      s.detail = (e as Error).message;
      throw e;
    } finally {
      s.endedAt = Date.now();
      save();
    }
  };

  try {
    const secret = secretsFor(run.connectionId);
    if (!secret) throw new StepError("The store account for this release was disconnected. Connect it again and restart the release.", true);
    if (run.store === "play") await runPlay(r, run, JSON.parse(secret) as ServiceAccount, step, log);
    else await runIos(r, run, JSON.parse(secret) as AscKey, step, log);
  } catch (e) {
    const needs = e instanceof StepError && e.needsAction;
    run.state = needs ? "needs-action" : "failed";
    run.message = (e as Error).message;
    log(`${needs ? "Needs action" : "Failed"}: ${run.message}`);
    for (const s of run.steps) if (s.state === "waiting") s.state = "skipped";
  } finally {
    save(true);
  }
}

type StepFn = <T>(id: string, fn: () => Promise<T>, detail?: (v: T) => string | undefined) => Promise<T>;

function buildInput(r: Release, buildNumber: number, log: (l: string) => void): BuildInput {
  const bp = r.blueprint as { theme?: Record<string, unknown>; app?: { tagline?: string } };
  return {
    releaseId: r.id,
    source: r.source,
    appName: r.appName,
    appId: r.appId,
    version: r.version,
    buildNumber,
    log,
    blueprint: r.blueprint,
    // Read in Dart with String.fromEnvironment("KK_APP_NAME") etc.; KK_BLUEPRINT holds every choice as JSON
    defines: {
      KK_APP_NAME: r.appName,
      KK_APP_ID: r.appId,
      KK_TAGLINE: bp.app?.tagline ?? "",
      KK_PRIMARY: String(bp.theme?.primary ?? ""),
      KK_ACCENT: String(bp.theme?.accent ?? ""),
      KK_DARK: String(bp.theme?.mode === "dark"),
      KK_FONT: String(bp.theme?.font ?? ""),
      KK_RADIUS: String(bp.theme?.radius ?? ""),
      KK_BLUEPRINT: JSON.stringify(r.blueprint),
    },
  };
}

async function runPlay(r: Release, run: StoreRun, sa: ServiceAccount, step: StepFn, log: (l: string) => void) {
  const found = await step("check", () => verifyPlay(sa, r.appId), (v) => v.message);
  const versionCode = found.appFound ? await nextVersionCode(sa, r.appId) : 1;
  run.buildNumber = versionCode;
  const input = buildInput(r, versionCode, log);
  const aab = await step("build", () => buildAndroid(input), () => `${r.appName} ${r.version} (${versionCode})`);
  run.artifact = await step("sign", () => signAndroid(aab, input), () => "Signed .aab ready to download");

  if (!found.appFound) {
    await step("upload", async () => {
      throw new StepError(
        `${r.appId} isn't in Play Console yet. Google requires the first release by hand: create the app in Play Console, finish the store listing, content rating and data safety forms, then upload the signed .aab (Download below) to a testing track. After that, press Launch again and every update is uploaded automatically.`,
        true,
      );
    });
    return;
  }

  const bp = r.blueprint as { publishing?: { listing?: PlayListing } };
  const res = await step(
    "upload",
    () => publishBundle(sa, { packageName: r.appId, aab: run.artifact!, track: run.track ?? "internal", releaseName: `${r.version} (${versionCode})`, listing: bp.publishing?.listing, log }),
    (v) => `versionCode ${v.versionCode} on the ${run.track} track${v.status === "draft" ? " (saved as a draft)" : ""}`,
  );
  const s = run.steps.find((x) => x.id === "review")!;
  s.state = res.status === "draft" ? "needs-action" : "done";
  s.detail =
    res.status === "draft"
      ? "The app is still a draft in Play Console: open it there and roll out the saved release."
      : run.track === "production"
        ? "Sent to Google. Review usually takes a few hours to 3 days; Play Console shows the review status."
        : `Live for testers on the ${run.track} track once Google's check finishes (usually minutes).`;
  run.state = res.status === "draft" ? "needs-action" : "done";
  run.message = s.detail;
  run.review = { state: res.status, label: s.detail, live: false, checkedAt: Date.now() };
}

async function runIos(r: Release, run: StoreRun, key: AscKey, step: StepFn, log: (l: string) => void) {
  const app = await step(
    "check",
    async () => {
      await ensureBundleId(key, r.appId, r.appName, log);
      const a = await findApp(key, r.appId);
      if (!a)
        throw new StepError(
          `There's no app for ${r.appId} in App Store Connect yet, and Apple doesn't let anyone create one through the API. In App Store Connect → Apps → + → New App, pick bundle ID ${r.appId} (already registered for you), then press Launch again.`,
          true,
        );
      return a;
    },
    (a) => `${a.attributes.name} (${r.appId})`,
  );
  const buildNumber = await nextBuildNumber(key, app.id);
  run.buildNumber = buildNumber;
  const input = buildInput(r, buildNumber, log);

  const uploadStep = run.steps.find((x) => x.id === "upload")!;
  await step(
    "build",
    () =>
      buildAndUploadIos(input, key, () => {
        // archive finished: the rest of buildAndUploadIos is the export + upload
        const b = run.steps.find((x) => x.id === "build")!;
        b.state = "done";
        b.endedAt = Date.now();
        b.detail = `${r.appName} ${r.version} (${buildNumber})`;
        uploadStep.state = "running";
        uploadStep.startedAt = Date.now();
        save();
      }),
    () => `${r.appName} ${r.version} (${buildNumber})`,
  ).catch((e) => {
    // a failure after the archive belongs to the upload step
    if (uploadStep.state === "running") {
      run.steps.find((x) => x.id === "build")!.state = "done";
      uploadStep.state = "failed";
      uploadStep.detail = (e as Error).message;
      uploadStep.endedAt = Date.now();
    }
    throw e;
  });
  uploadStep.state = "done";
  uploadStep.endedAt = Date.now();
  uploadStep.detail = `Build ${buildNumber} sent to Apple`;
  save();

  const buildId = await step("processing", () => waitForProcessing(key, app.id, buildNumber, log), () => `Build ${buildNumber} is in TestFlight`);
  const sub = await step("submit", () => submitForReview(key, app.id, buildId, r.version, log), () => `Version ${r.version} submitted`);
  run.versionId = sub.versionId;
  const s = run.steps.find((x) => x.id === "review")!;
  s.state = "running";
  s.detail = "Waiting for review (usually 24–48 hours)";
  run.state = "done";
  run.message = "Submitted to Apple. This tracker updates as the review moves.";
  run.review = { state: "WAITING_FOR_REVIEW", label: "Waiting for review", live: false, checkedAt: Date.now() };
}

/* ------------------------------------------------------------------ */
/* Review follow-up                                                    */
/* ------------------------------------------------------------------ */

const APPLE_STATES: Record<string, { label: string; live?: boolean; done?: boolean; bad?: boolean }> = {
  WAITING_FOR_REVIEW: { label: "Waiting for review" },
  IN_REVIEW: { label: "In review" },
  PENDING_DEVELOPER_RELEASE: { label: "Approved: release it from App Store Connect", done: true },
  PENDING_APPLE_RELEASE: { label: "Approved, releasing", done: true },
  PROCESSING_FOR_APP_STORE: { label: "Approved, going live", done: true },
  READY_FOR_SALE: { label: "🎉 Live on the App Store", live: true, done: true },
  REJECTED: { label: "Rejected: see App Store Connect → Resolution Center", bad: true },
  METADATA_REJECTED: { label: "Listing rejected: see App Store Connect → Resolution Center", bad: true },
  DEVELOPER_REJECTED: { label: "Pulled from review", bad: true },
};

/** Every few minutes, ask Apple where submitted versions are in review */
export function startReviewWatcher() {
  const tick = async () => {
    const cutoff = Date.now() - 30 * 86_400_000;
    for (const r of db.releases) {
      if (r.createdAt < cutoff) continue;
      for (const run of r.runs) {
        if (run.store !== "appstore" || !run.versionId || run.review?.live) continue;
        const secret = secretsFor(run.connectionId);
        if (!secret) continue;
        try {
          const state = await versionState(JSON.parse(secret) as AscKey, run.versionId);
          if (state === run.review?.state) continue;
          const info = APPLE_STATES[state] ?? { label: state.replace(/_/g, " ").toLowerCase() };
          run.review = { state, label: info.label, live: !!info.live, checkedAt: Date.now() };
          const s = run.steps.find((x) => x.id === "review")!;
          s.detail = info.label;
          s.state = info.bad ? "needs-action" : info.done ? "done" : "running";
          if (info.done) s.endedAt = Date.now();
          r.updatedAt = Date.now();
          save();
        } catch {
          /* try again next tick */
        }
      }
    }
  };
  setInterval(() => void tick(), 5 * 60_000);
  void tick();
}
