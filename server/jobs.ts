import { existsSync } from "node:fs";
import {
  APPLE_CATEGORY,
  ensureBundleId,
  ensureVersion,
  findApp,
  nextBuildNumber,
  pushListing,
  submitForReview,
  uploadScreenshots,
  versionState,
  waitForProcessing,
  type AscKey,
  type ListingResult,
} from "./appstore.ts";
import { buildAndUploadIos, buildAndroid, cleanWorkspace, releaseIconFile, signAndroid, type BuildInput } from "./build.ts";
import { db, save, type ChecklistItem, type Release, type Step, type StoreRun } from "./db.ts";
import { nextVersionCode, promoteDraft, publishBundle, publishListing, verifyPlay, type PlayImages, type PlayListing, type ServiceAccount } from "./play.ts";
import { captureShots, playIcon } from "./shots.ts";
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
  ["shots", "Capturing store screenshots"],
  ["upload", "Uploading the app, listing and screenshots"],
  ["review", "Google review"],
];
const IOS_STEPS: [string, string][] = [
  ["check", "Checking App Store Connect"],
  ["build", "Building and signing the iPhone app"],
  ["upload", "Uploading to App Store Connect"],
  ["processing", "Apple processing the build"],
  ["shots", "Capturing store screenshots"],
  ["listing", "Filling in the App Store listing"],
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

/** Start one store's run again from the top (the client finished a console step the run was waiting on) */
function restart(r: Release, run: StoreRun) {
  const fresh = newRun(run.store, run.connectionId, run.track);
  const log = run.log;
  Object.assign(run, { ...fresh, log, blocker: undefined, checklist: undefined, message: undefined, artifact: undefined });
  run.log.push(`${new Date().toISOString().slice(11, 19)} Starting again: the store step it was waiting on is done`);
  r.updatedAt = Date.now();
  save(true);
  queue.push({ release: r, run });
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

/* ------------------------------------------------------------------ */
/* Screenshots and listings                                            */
/* ------------------------------------------------------------------ */

const PORT = Number(process.env.KK_PORT ?? 8787);

/**
 * Store screenshots for every store in the release, captured once and shared by the runs.
 * Not fatal: without them the release still goes out and the checklist asks for screenshots.
 */
async function shotsStep(r: Release, run: StoreRun, step: StepFn, log: (l: string) => void): Promise<boolean> {
  const s = run.steps.find((x) => x.id === "shots")!;
  const have = (r.shots?.[run.store === "play" ? "play" : "iphone"] ?? []).filter((f) => existsSync(f));
  if (have.length) {
    s.state = "done";
    s.detail = `${have.length} screenshots${run.store === "play" && r.shots?.graphic ? " and the feature graphic" : ""}`;
    save();
    return true;
  }
  try {
    const set = await step("shots", () => captureShots(r, r.runs.map((x) => x.store), PORT, log), (v) => `${(run.store === "play" ? v.play : v.iphone).length} screenshots${run.store === "play" && v.graphic ? " and the feature graphic" : ""}`);
    r.shots = set;
    save();
    return true;
  } catch (e) {
    s.state = "skipped";
    s.detail = `Not captured: ${(e as Error).message}. Add screenshots in the store console instead.`;
    log(s.detail);
    save();
    return false;
  }
}

function playImages(r: Release): PlayImages | undefined {
  const phone = (r.shots?.play ?? []).filter((f) => existsSync(f));
  const icon = playIcon(releaseIconFile(r.id));
  if (!phone.length && !icon) return undefined;
  return { phone, graphic: r.shots?.graphic && existsSync(r.shots.graphic) ? r.shots.graphic : undefined, icon };
}

interface BlueprintListing {
  title: string;
  shortDescription: string;
  fullDescription: string;
  appStoreCategory?: string;
  privacyUrl?: string;
  supportEmail?: string;
}
const listingOf = (r: Release) => (r.blueprint as { publishing?: { listing?: BlueprintListing; rating?: { answers?: Record<string, boolean> } } }).publishing;

/** Keywords for Apple (100 characters, comma separated): the app's name words, category and features */
function keywordsFor(r: Release, l: BlueprintListing): string {
  const words = [...r.appName.split(/\s+/), l.appStoreCategory ?? "", ...l.shortDescription.split(/[^A-Za-z]+/)].map((w) => w.toLowerCase()).filter((w) => w.length > 3);
  const out: string[] = [];
  for (const w of words) if (!out.includes(w) && [...out, w].join(",").length <= 100) out.push(w);
  return out.join(",");
}

function appleListing(r: Release) {
  const pub = listingOf(r);
  const l = pub?.listing ?? { title: r.appName, shortDescription: r.appName, fullDescription: r.appName };
  const privacyUrl = l.privacyUrl || `https://${r.appId.split(".").slice(1, 2)[0] ?? "app"}.karokits.app/privacy`;
  const a = pub?.rating?.answers ?? {};
  return {
    name: l.title,
    subtitle: l.shortDescription.length <= 30 ? l.shortDescription : (r.blueprint as { app?: { tagline?: string } }).app?.tagline?.slice(0, 30) ?? "",
    description: l.fullDescription,
    keywords: keywordsFor(r, l),
    // Apple wants a support web page; the privacy page's site is the closest we have
    supportUrl: new URL(privacyUrl).origin,
    privacyUrl,
    category: APPLE_CATEGORY[l.appStoreCategory ?? ""],
    rating: { interact: !!a.interact, alcohol: !!a.alcohol, gambling: !!a.gambling, mature: !!a.mature },
  };
}

/* ------------------------------------------------------------------ */
/* Checklists: the one-time console steps, with links                   */
/* ------------------------------------------------------------------ */

const PLAY_CONSOLE = "https://play.google.com/console";
const ASC = "https://appstoreconnect.apple.com/apps";

function playChecklist(r: Release, run: StoreRun, stage: "app-missing" | "draft", graphicsSent: boolean): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  if (stage === "app-missing")
    items.push(
      { id: "create", label: "Create the app in Play Console", detail: `All apps → Create app. Use the name “${r.appName}”, then accept the declarations.`, url: PLAY_CONSOLE, done: false },
      { id: "first-upload", label: "Upload the signed .aab once", detail: "Testing → Internal testing → Create new release → upload the file from “Download signed .aab” below. Google only lets the first upload of a new app happen in Play Console; it ties the package name to your app.", url: PLAY_CONSOLE, done: false },
    );
  items.push(
    { id: "listing", label: "Store listing, screenshots, feature graphic and icon", detail: graphicsSent ? "Sent by Karo Kits" : stage === "app-missing" ? "Sent automatically as soon as the app exists in Play Console" : "Add them in Grow → Store presence → Main store listing", url: PLAY_CONSOLE, done: graphicsSent },
    { id: "app-content", label: "App content forms", detail: "Policy → App content: privacy policy, app access (a demo login if the app needs sign-in), ads, content rating questionnaire, target audience and data safety. Google has no API for these.", url: PLAY_CONSOLE, done: false },
    { id: "contact", label: "Store settings: contact email and category", detail: `Grow → Store presence → Store settings. Category: ${listingOf(r)?.listing ? (r.blueprint as { publishing?: { listing?: { playCategory?: string } } }).publishing?.listing?.playCategory ?? "" : ""}`.trim(), url: PLAY_CONSOLE, done: false },
    { id: "rollout", label: "Roll out the release", detail: `Karo Kits rolls it out on the ${run.track ?? "internal"} track by itself as soon as Google allows it (after your first publish in Play Console). Every later update is fully automatic.`, done: false },
  );
  return items;
}

function appleMissingChecklist(r: Release): ChecklistItem[] {
  return [
    { id: "bundle", label: `Bundle ID ${r.appId}`, detail: "Registered with Apple by Karo Kits", done: true },
    { id: "create", label: "Create the app record", detail: `App Store Connect → Apps → + → New App: platform iOS, name “${r.appName}”, bundle ID ${r.appId}, any SKU. Apple doesn't allow this through its API. This release continues by itself once it exists.`, url: ASC, done: false },
  ];
}

function appleSubmitChecklist(run: StoreRun, listing: ListingResult | undefined, shotsSent: boolean): ChecklistItem[] {
  const app = run.appleAppId ? `${ASC}/${run.appleAppId}` : ASC;
  const ok = (what: string) => !!listing?.done.includes(what);
  const why = (what: string) => listing?.failed.find((f) => f.what === what)?.why;
  return [
    { id: "words", label: "Description, keywords and support URL", detail: ok("description, keywords and support URL") ? "Filled in by Karo Kits" : `Fill in on the version page. ${why("description, keywords and support URL") ?? ""}`.trim(), url: `${app}/distribution/ios/version/inflight`, done: ok("description, keywords and support URL") },
    { id: "name", label: "Name, subtitle and privacy policy URL", detail: ok("name, subtitle and privacy URL") ? "Filled in by Karo Kits" : `App Information page. ${why("name, subtitle and privacy URL") ?? ""}`.trim(), url: `${app}/distribution/info`, done: ok("name, subtitle and privacy URL") },
    { id: "shots", label: "iPhone screenshots", detail: shotsSent ? "Uploaded by Karo Kits (6.9-inch)" : "Add at least one 6.9-inch iPhone screenshot on the version page", url: `${app}/distribution/ios/version/inflight`, done: shotsSent },
    { id: "rating", label: "Age rating", detail: ok("age rating") ? "Answered from your Go live answers; check it on App Information" : "App Information → Age Rating → Edit", url: `${app}/distribution/info`, done: ok("age rating") },
    { id: "privacy", label: "App Privacy answers", detail: "App Privacy → Get Started: which data the app collects. Apple has no API for this.", url: `${app}/distribution/privacy`, done: false },
    { id: "pricing", label: "Price and availability", detail: "Pricing and Availability: choose Free (or a price) and the countries", url: `${app}/distribution/pricing`, done: false },
    { id: "review", label: "App Review contact and demo login", detail: "On the version page under App Review Information: your name, phone and email, plus a demo account if the app needs sign-in", url: `${app}/distribution/ios/version/inflight`, done: false },
    { id: "submit", label: "Submit for review", detail: "Karo Kits tries again every 15 minutes and submits as soon as Apple accepts. Later updates go through on their own.", done: false },
  ];
}

/* ------------------------------------------------------------------ */
/* The runs                                                            */
/* ------------------------------------------------------------------ */

async function runPlay(r: Release, run: StoreRun, sa: ServiceAccount, step: StepFn, log: (l: string) => void) {
  const found = await step("check", () => verifyPlay(sa, r.appId), (v) => v.message);
  const versionCode = found.appFound ? await nextVersionCode(sa, r.appId) : 1;
  run.buildNumber = versionCode;
  const input = buildInput(r, versionCode, log);
  const aab = await step("build", () => buildAndroid(input), () => `${r.appName} ${r.version} (${versionCode})`);
  run.artifact = await step("sign", () => signAndroid(aab, input), () => "Signed .aab ready to download");
  await shotsStep(r, run, step, log);

  if (!found.appFound) {
    run.blocker = "play-app-missing";
    run.checklist = playChecklist(r, run, "app-missing", false);
    await step("upload", async () => {
      throw new StepError(`${r.appId} isn't in Play Console yet. Google needs the first upload of a new app done in Play Console; the checklist below shows the two steps. Karo Kits checks every 10 minutes and sends the listing and screenshots once the app is there.`, true);
    });
    return;
  }

  const bp = r.blueprint as { publishing?: { listing?: PlayListing } };
  const images = playImages(r);
  const res = await step(
    "upload",
    () => publishBundle(sa, { packageName: r.appId, aab: run.artifact!, track: run.track ?? "internal", releaseName: `${r.version} (${versionCode})`, listing: bp.publishing?.listing, images, log }),
    (v) => `versionCode ${v.versionCode} on the ${run.track} track${v.status === "draft" ? " (saved as a draft)" : ""}${images?.phone.length ? `, ${images.phone.length} screenshots` : ""}`,
  );
  const s = run.steps.find((x) => x.id === "review")!;
  if (res.status === "draft") {
    run.blocker = "play-draft";
    run.checklist = playChecklist(r, run, "draft", !!images?.phone.length);
  }
  s.state = res.status === "draft" ? "needs-action" : "done";
  s.detail =
    res.status === "draft"
      ? "Saved as a draft: Google allows roll-outs only after the app's first publish. Finish the checklist; Karo Kits rolls it out by itself."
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
      if (!a) {
        run.blocker = "apple-app-missing";
        run.checklist = appleMissingChecklist(r);
        throw new StepError(`There's no app for ${r.appId} in App Store Connect yet, and Apple doesn't let anyone create one through its API. Create it once (checklist below); Karo Kits checks every 10 minutes and carries on by itself.`, true);
      }
      return a;
    },
    (a) => `${a.attributes.name} (${r.appId})`,
  );
  run.appleAppId = app.id;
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

  run.buildId = await step("processing", () => waitForProcessing(key, app.id, buildNumber, log), () => `Build ${buildNumber} is in TestFlight`);
  const shots = await shotsStep(r, run, step, log);

  // The listing: everything Apple's API allows. Refusals don't stop the release; they go on the checklist.
  const versionId = await ensureVersion(key, app.id, r.version, log);
  run.versionId = versionId;
  let shotsSent = false;
  const listing = await step(
    "listing",
    async () => {
      const res = await pushListing(key, app.id, versionId, appleListing(r), log);
      const files = (r.shots?.iphone ?? []).filter((f) => existsSync(f));
      if (shots && files.length) {
        try {
          await uploadScreenshots(key, versionId, files, log);
          shotsSent = true;
        } catch (e) {
          res.failed.push({ what: "screenshots", why: (e as Error).message });
        }
      }
      return res;
    },
    (v) => (v.failed.length ? `Filled in ${v.done.length} of ${v.done.length + v.failed.length} parts${shotsSent ? " and the screenshots" : ""}; the rest is on the checklist` : `Listing${shotsSent ? ", screenshots" : ""}, category and age rating filled in`),
  );
  run.checklist = appleSubmitChecklist(run, listing, shotsSent);

  await step("submit", async () => {
    try {
      return await submitForReview(key, app.id, versionId, run.buildId!, r.version, log);
    } catch (e) {
      run.blocker = "apple-submit";
      throw e;
    }
  }, () => `Version ${r.version} submitted`);
  markSubmitted(run);
}

/** The run is with Apple now: the review watcher follows it from here */
function markSubmitted(run: StoreRun) {
  const s = run.steps.find((x) => x.id === "review")!;
  s.state = "running";
  s.detail = "Waiting for review (usually 24–48 hours)";
  run.state = "done";
  run.blocker = undefined;
  if (run.checklist) run.checklist = run.checklist.map((c) => ({ ...c, done: true }));
  run.message = "Submitted to Apple. This tracker updates as the review moves.";
  run.review = { state: "WAITING_FOR_REVIEW", label: "Waiting for review", live: false, checkedAt: Date.now() };
}

/* ------------------------------------------------------------------ */
/* Blocked runs: notice when the client finished the console step       */
/* ------------------------------------------------------------------ */

const RECHECK_MIN: Record<string, number> = { "play-app-missing": 10, "play-draft": 10, "apple-app-missing": 10, "apple-submit": 15 };

/**
 * Look once whether what a run waits on is done, and carry on if it is.
 * Returns a short sentence for the "Check again" button.
 */
export async function followUp(r: Release, run: StoreRun): Promise<string> {
  if (!run.blocker) return "Nothing is waiting on you for this store";
  const secret = secretsFor(run.connectionId);
  if (!secret) return "The store account was disconnected; connect it again";
  const log = (line: string) => {
    run.log.push(`${new Date().toISOString().slice(11, 19)} ${line}`);
    r.updatedAt = Date.now();
  };
  run.recheckedAt = Date.now();
  try {
    if (run.blocker === "apple-app-missing") {
      const app = await findApp(JSON.parse(secret) as AscKey, r.appId);
      if (!app) return "The app record isn't in App Store Connect yet";
      restart(r, run);
      return "Found the app in App Store Connect: the release is running again";
    }
    if (run.blocker === "apple-submit") {
      if (!run.appleAppId || !run.buildId || !run.versionId) return "This release needs to be started again";
      await submitForReview(JSON.parse(secret) as AscKey, run.appleAppId, run.versionId, run.buildId, r.version, log);
      const s = run.steps.find((x) => x.id === "submit")!;
      s.state = "done";
      s.detail = `Version ${r.version} submitted`;
      markSubmitted(run);
      return "Submitted to Apple for review";
    }
    const sa = JSON.parse(secret) as ServiceAccount;
    if (run.blocker === "play-app-missing") {
      const v = await verifyPlay(sa, r.appId);
      if (!v.appFound) return "The app isn't in Play Console yet (or its first upload hasn't finished)";
      const images = playImages(r);
      await publishListing(sa, { packageName: r.appId, listing: (r.blueprint as { publishing?: { listing?: PlayListing } }).publishing?.listing, images, log });
      const up = run.steps.find((x) => x.id === "upload")!;
      up.state = "done";
      up.detail = "First upload done in Play Console; listing and graphics sent by Karo Kits";
      run.blocker = "play-draft";
      run.checklist = playChecklist(r, run, "draft", !!images?.phone.length).map((c) => (c.id === "rollout" ? { ...c, detail: "Roll out the release you uploaded once Play Console lets you (Publishing overview). Every later update is fully automatic." } : c));
      run.message = "Found the app in Play Console and sent the listing and screenshots. Finish the remaining forms there.";
      return run.message;
    }
    if (run.blocker === "play-draft") {
      const res = await promoteDraft(sa, r.appId, run.buildNumber ?? 0, log);
      if (res === "still-draft") return "Google still only allows drafts: finish the App content forms and publish once in Play Console";
      const s = run.steps.find((x) => x.id === "review")!;
      s.state = "done";
      s.detail = res === "rolled-out" ? `Rolled out on the ${run.track} track` : "Rolled out from Play Console";
      run.state = "done";
      run.blocker = undefined;
      if (run.checklist) run.checklist = run.checklist.map((c) => ({ ...c, done: true }));
      run.message = s.detail;
      run.review = { state: "completed", label: s.detail, live: run.track === "production", checkedAt: Date.now() };
      return s.detail;
    }
    return "Nothing to check";
  } catch (e) {
    return `Couldn't check: ${(e as Error).message}`;
  } finally {
    save(true);
  }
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

const lastReviewPoll = new Map<string, number>();

/** Every few minutes, ask Apple where submitted versions are in review, and look at runs waiting on the client */
export function startReviewWatcher() {
  let ticking = false;
  const tick = async () => {
    if (ticking) return;
    ticking = true;
    try {
      await sweep();
    } finally {
      ticking = false;
    }
  };
  const sweep = async () => {
    const cutoff = Date.now() - 30 * 86_400_000;
    for (const r of db.releases) {
      if (r.createdAt < cutoff) continue;
      for (const run of r.runs) {
        if (run.blocker && run.state === "needs-action") {
          if (Date.now() - (run.recheckedAt ?? 0) >= (RECHECK_MIN[run.blocker] ?? 10) * 60_000) await followUp(r, run);
          continue;
        }
        if (run.store !== "appstore" || !run.versionId || run.state !== "done" || run.review?.live) continue;
        const key = `${r.id}:${run.store}`;
        if (Date.now() - (lastReviewPoll.get(key) ?? 0) < 5 * 60_000) continue;
        lastReviewPoll.set(key, Date.now());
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
  setInterval(() => void tick(), 60_000);
  void tick();
}
