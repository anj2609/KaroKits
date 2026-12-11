import { createHash, createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { StepError, sleep, type Log } from "./util.ts";

/**
 * App Store Connect API, called directly over REST with an API key (issuer id, key id, .p8).
 * The same key lets Xcode sign and upload builds (-authenticationKey… flags).
 */

export interface AscKey {
  issuerId: string;
  keyId: string;
  /** Contents of the AuthKey_XXXX.p8 file */
  privateKey: string;
  /** Apple Developer team id (10 characters), used for signing */
  teamId: string;
}

const API = "https://api.appstoreconnect.apple.com/v1";

export function checkKeyShape(k: Partial<AscKey>): AscKey {
  const issuerId = k.issuerId?.trim() ?? "";
  const keyId = k.keyId?.trim() ?? "";
  const teamId = k.teamId?.trim() ?? "";
  const privateKey = k.privateKey?.trim() ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(issuerId)) throw new StepError("Issuer ID should look like 57246542-96fe-1a63-e053-0824d011072a (App Store Connect → Users and Access → Integrations).");
  if (!/^[A-Z0-9]{10}$/.test(keyId)) throw new StepError("Key ID is 10 letters and digits, e.g. 2X9R4HXF34.");
  if (!/^[A-Z0-9]{10}$/.test(teamId)) throw new StepError("Team ID is 10 letters and digits (developer.apple.com → Membership details).");
  if (!privateKey.includes("BEGIN PRIVATE KEY")) throw new StepError("Paste or upload the whole AuthKey_XXXX.p8 file, including the BEGIN/END PRIVATE KEY lines.");
  try {
    createPrivateKey(privateKey);
  } catch {
    throw new StepError("The .p8 key could not be read. Download it again from App Store Connect.");
  }
  return { issuerId, keyId, teamId, privateKey };
}

function jwt(k: AscKey) {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${enc({ alg: "ES256", kid: k.keyId, typ: "JWT" })}.${enc({ iss: k.issuerId, iat: now, exp: now + 15 * 60, aud: "appstoreconnect-v1" })}`;
  const sig = sign("sha256", Buffer.from(unsigned), { key: createPrivateKey(k.privateKey), dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${unsigned}.${sig}`;
}

interface Resource<A> {
  id: string;
  attributes: A;
}

async function call<T>(k: AscKey, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${jwt(k)}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const err = json?.errors?.[0];
    const msg: string = err ? `${err.title}${err.detail ? `: ${err.detail}` : ""}` : `HTTP ${res.status}`;
    if (res.status === 401) throw new StepError("Apple rejected the API key. Check the issuer ID and key ID, and that the key hasn't been revoked.", true);
    if (res.status === 403) throw new StepError(`This API key can't do that. Give it the App Manager role in App Store Connect. (${msg})`, true);
    throw new StepError(`App Store Connect: ${msg}`);
  }
  return json as T;
}

export async function verifyAppStore(k: AscKey, bundleId?: string): Promise<{ appFound?: boolean; message: string }> {
  await call(k, "GET", "/apps?limit=1");
  if (!bundleId) return { message: `Key ${k.keyId} works` };
  const app = await findApp(k, bundleId);
  return app
    ? { appFound: true, message: `${bundleId} found in App Store Connect` }
    : { appFound: false, message: `There's no app with bundle ID ${bundleId} in App Store Connect yet. Apple doesn't let anyone create the app record through the API: create it once in App Store Connect → Apps → +.` };
}

export async function findApp(k: AscKey, bundleId: string): Promise<Resource<{ name: string; bundleId: string }> | undefined> {
  const r = await call<{ data: Resource<{ name: string; bundleId: string }>[] }>(k, "GET", `/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&limit=1`);
  return r.data.find((a) => a.attributes.bundleId === bundleId);
}

/** Register the bundle id with Apple if it isn't yet (needed before the app record can be created) */
export async function ensureBundleId(k: AscKey, bundleId: string, name: string, log: Log) {
  const r = await call<{ data: Resource<{ identifier: string }>[] }>(k, "GET", `/bundleIds?filter[identifier]=${encodeURIComponent(bundleId)}&limit=5`);
  if (r.data.some((b) => b.attributes.identifier === bundleId)) return;
  await call(k, "POST", "/bundleIds", { data: { type: "bundleIds", attributes: { identifier: bundleId, name: name.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 60) || "App", platform: "IOS" } } });
  log(`Registered bundle ID ${bundleId} with Apple`);
}

/** One above the highest build number Apple has for this app */
export async function nextBuildNumber(k: AscKey, appId: string): Promise<number> {
  const r = await call<{ data: Resource<{ version: string }>[] }>(k, "GET", `/builds?filter[app]=${appId}&sort=-uploadedDate&limit=50&fields[builds]=version`);
  return Math.max(0, ...r.data.map((b) => Number.parseInt(b.attributes.version, 10)).filter(Number.isFinite)) + 1;
}

/**
 * After upload Apple processes the build (usually 5–30 minutes). Poll until it is VALID
 * (ready in TestFlight and for submission) or fails.
 */
export async function waitForProcessing(k: AscKey, appId: string, buildNumber: number, log: Log, timeoutMin = 90): Promise<string> {
  const until = Date.now() + timeoutMin * 60_000;
  let last = "";
  while (Date.now() < until) {
    const r = await call<{ data: Resource<{ processingState: string }>[] }>(k, "GET", `/builds?filter[app]=${appId}&filter[version]=${buildNumber}&limit=1&fields[builds]=processingState`);
    const state = r.data[0]?.attributes.processingState ?? "NOT_RECEIVED_YET";
    if (state !== last) log(`Apple processing: ${state}`);
    last = state;
    if (state === "VALID") return r.data[0].id;
    if (state === "FAILED" || state === "INVALID") throw new StepError(`Apple marked build ${buildNumber} as ${state}. App Store Connect → TestFlight shows why (often a missing permission text in Info.plist).`, true);
    await sleep(30_000);
  }
  throw new StepError(`Apple hasn't finished processing build ${buildNumber} after ${timeoutMin} minutes. Check TestFlight in App Store Connect.`);
}

const EDITABLE = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"];

/** The editable App Store version for this release: reuses one that isn't submitted yet, or creates it */
export async function ensureVersion(k: AscKey, appId: string, versionString: string, log: Log): Promise<string> {
  const versions = await call<{ data: Resource<{ versionString: string; appStoreState: string }>[] }>(
    k,
    "GET",
    `/apps/${appId}/appStoreVersions?filter[platform]=IOS&filter[appStoreState]=${EDITABLE.join(",")}&limit=5`,
  );
  const version = versions.data[0];
  if (!version) {
    const r = await call<{ data: Resource<{ versionString: string }> }>(k, "POST", "/appStoreVersions", {
      data: { type: "appStoreVersions", attributes: { platform: "IOS", versionString }, relationships: { app: { data: { type: "apps", id: appId } } } },
    });
    log(`Created App Store version ${versionString}`);
    return r.data.id;
  }
  if (version.attributes.versionString !== versionString) {
    await call(k, "PATCH", `/appStoreVersions/${version.id}`, { data: { type: "appStoreVersions", id: version.id, attributes: { versionString } } });
  }
  return version.id;
}

/* ------------------------------------------------------------------ */
/* Store listing: words, category, age rating, screenshots              */
/* ------------------------------------------------------------------ */

export interface AppleListing {
  name: string;
  subtitle: string;
  description: string;
  keywords: string;
  supportUrl: string;
  privacyUrl: string;
  /** Apple category id, e.g. FOOD_AND_DRINK */
  category?: string;
  rating: { interact: boolean; alcohol: boolean; gambling: boolean; mature: boolean };
}

/** The portal's category names → Apple's category ids */
export const APPLE_CATEGORY: Record<string, string> = {
  Business: "BUSINESS",
  Education: "EDUCATION",
  Entertainment: "ENTERTAINMENT",
  "Food & Drink": "FOOD_AND_DRINK",
  "Health & Fitness": "HEALTH_AND_FITNESS",
  Lifestyle: "LIFESTYLE",
  Navigation: "NAVIGATION",
  Productivity: "PRODUCTIVITY",
  Shopping: "SHOPPING",
  "Social Networking": "SOCIAL_NETWORKING",
  Travel: "TRAVEL",
  News: "NEWS",
  Finance: "FINANCE",
  Medical: "MEDICAL",
  Music: "MUSIC",
  Sports: "SPORTS",
  Utilities: "UTILITIES",
};

const LOCALE = "en-US";
type Loc = Resource<{ locale: string }>;

/** What the listing step managed, and what Apple still needs from the client (for the checklist) */
export interface ListingResult {
  done: string[];
  failed: { what: string; why: string }[];
}

/**
 * Fill in everything Apple's API allows for the version: description, keywords, support URL,
 * name, subtitle, privacy URL, category and age rating. Each part is tried on its own, so one
 * refusal (say, a name already taken) doesn't stop the rest; refusals go on the checklist.
 */
export async function pushListing(k: AscKey, appId: string, versionId: string, l: AppleListing, log: Log): Promise<ListingResult> {
  const out: ListingResult = { done: [], failed: [] };
  const attempt = async (what: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      out.done.push(what);
    } catch (e) {
      const why = (e as Error).message.replace(/^App Store Connect: /, "");
      out.failed.push({ what, why });
      log(`App Store listing: couldn't set ${what}: ${why}`);
    }
  };

  // Version words: description, keywords, support URL
  await attempt("description, keywords and support URL", async () => {
    const vLocs = await call<{ data: Loc[] }>(k, "GET", `/appStoreVersions/${versionId}/appStoreVersionLocalizations?limit=50`);
    const attributes = { description: l.description.slice(0, 4000), keywords: l.keywords.slice(0, 100), supportUrl: l.supportUrl };
    const loc = vLocs.data.find((x) => x.attributes.locale === LOCALE) ?? vLocs.data[0];
    if (loc) await call(k, "PATCH", `/appStoreVersionLocalizations/${loc.id}`, { data: { type: "appStoreVersionLocalizations", id: loc.id, attributes } });
    else
      await call(k, "POST", "/appStoreVersionLocalizations", {
        data: { type: "appStoreVersionLocalizations", attributes: { locale: LOCALE, ...attributes }, relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: versionId } } } },
      });
  });

  // App info: name, subtitle, privacy URL, category, age rating (on the app info that's still editable)
  const infos = await call<{ data: Resource<{ appStoreState?: string; state?: string }>[] }>(k, "GET", `/apps/${appId}/appInfos?limit=10`).catch(() => ({ data: [] }));
  const live = ["READY_FOR_SALE", "READY_FOR_DISTRIBUTION", "ACCEPTED"];
  const info = infos.data.find((x) => !live.includes(x.attributes.appStoreState ?? x.attributes.state ?? "")) ?? infos.data[0];
  if (!info) {
    out.failed.push({ what: "name, subtitle, privacy URL, category and age rating", why: "Apple didn't return the app's info record" });
    return out;
  }
  await attempt("name, subtitle and privacy URL", async () => {
    const iLocs = await call<{ data: Loc[] }>(k, "GET", `/appInfos/${info.id}/appInfoLocalizations?limit=50`);
    const attributes = { name: l.name.slice(0, 30), subtitle: l.subtitle.slice(0, 30), privacyPolicyUrl: l.privacyUrl };
    const loc = iLocs.data.find((x) => x.attributes.locale === LOCALE) ?? iLocs.data[0];
    if (loc) await call(k, "PATCH", `/appInfoLocalizations/${loc.id}`, { data: { type: "appInfoLocalizations", id: loc.id, attributes } });
    else
      await call(k, "POST", "/appInfoLocalizations", {
        data: { type: "appInfoLocalizations", attributes: { locale: LOCALE, ...attributes }, relationships: { appInfo: { data: { type: "appInfos", id: info.id } } } },
      });
  });
  if (l.category)
    await attempt("category", () =>
      call(k, "PATCH", `/appInfos/${info.id}`, { data: { type: "appInfos", id: info.id, relationships: { primaryCategory: { data: { type: "appCategories", id: l.category } } } } }),
    );
  await attempt("age rating", async () => {
    const decl = await call<{ data: Resource<Record<string, unknown>> }>(k, "GET", `/appInfos/${info.id}/ageRatingDeclaration`);
    const level = (on: boolean) => (on ? "INFREQUENT_OR_MILD" : "NONE");
    // Only answers Apple has asked for years; Apple keeps newer questions as they are
    const attributes: Record<string, unknown> = {
      alcoholTobaccoOrDrugUseOrReferences: level(l.rating.alcohol),
      gamblingSimulated: "NONE",
      horrorOrFearThemes: level(l.rating.mature),
      matureOrSuggestiveThemes: level(l.rating.mature),
      medicalOrTreatmentInformation: "NONE",
      profanityOrCrudeHumor: "NONE",
      sexualContentGraphicAndNudity: "NONE",
      sexualContentOrNudity: "NONE",
      violenceCartoonOrFantasy: level(l.rating.mature),
      violenceRealistic: "NONE",
      violenceRealisticProlongedGraphicOrSadistic: "NONE",
      gambling: l.rating.gambling,
      contests: "NONE",
      unrestrictedWebAccess: false,
    };
    // keep only fields this declaration actually has, so a changed questionnaire doesn't fail the call
    const known = Object.fromEntries(Object.entries(attributes).filter(([key]) => key in decl.data.attributes));
    await call(k, "PATCH", `/ageRatingDeclarations/${decl.data.id}`, { data: { type: "ageRatingDeclarations", id: decl.data.id, attributes: known } });
  });
  log(`App Store listing filled in: ${out.done.join("; ") || "nothing"}`);
  return out;
}

/** iPhone 6.7"/6.9" screenshots (1290×2796): replaces the set on the version's en-US listing */
export async function uploadScreenshots(k: AscKey, versionId: string, files: string[], log: Log) {
  const vLocs = await call<{ data: Loc[] }>(k, "GET", `/appStoreVersions/${versionId}/appStoreVersionLocalizations?limit=50`);
  const loc = vLocs.data.find((x) => x.attributes.locale === LOCALE) ?? vLocs.data[0];
  if (!loc) throw new StepError("The App Store version has no listing language to attach screenshots to");
  const TYPE = "APP_IPHONE_67";
  const sets = await call<{ data: Resource<{ screenshotDisplayType: string }>[] }>(k, "GET", `/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?limit=50`);
  let set = sets.data.find((x) => x.attributes.screenshotDisplayType === TYPE);
  if (set) {
    const old = await call<{ data: Resource<unknown>[] }>(k, "GET", `/appScreenshotSets/${set.id}/appScreenshots?limit=50`);
    for (const o of old.data) await call(k, "DELETE", `/appScreenshots/${o.id}`);
  } else {
    set = (
      await call<{ data: Resource<{ screenshotDisplayType: string }> }>(k, "POST", "/appScreenshotSets", {
        data: { type: "appScreenshotSets", attributes: { screenshotDisplayType: TYPE }, relationships: { appStoreVersionLocalization: { data: { type: "appStoreVersionLocalizations", id: loc.id } } } },
      })
    ).data;
  }
  for (const file of files) {
    const bytes = readFileSync(file);
    // 1. reserve, 2. upload the parts Apple asks for, 3. commit with the file's MD5
    const res = await call<{ data: Resource<{ uploadOperations: { method: string; url: string; length: number; offset: number; requestHeaders: { name: string; value: string }[] }[] }> }>(k, "POST", "/appScreenshots", {
      data: { type: "appScreenshots", attributes: { fileName: basename(file), fileSize: bytes.length }, relationships: { appScreenshotSet: { data: { type: "appScreenshotSets", id: set.id } } } },
    });
    for (const op of res.data.attributes.uploadOperations ?? []) {
      const put = await fetch(op.url, {
        method: op.method,
        headers: Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value])),
        body: new Uint8Array(bytes.subarray(op.offset, op.offset + op.length)),
      });
      if (!put.ok) throw new StepError(`Uploading ${basename(file)} to Apple failed (HTTP ${put.status})`);
    }
    await call(k, "PATCH", `/appScreenshots/${res.data.id}`, {
      data: { type: "appScreenshots", id: res.data.id, attributes: { uploaded: true, sourceFileChecksum: createHash("md5").update(bytes).digest("hex") } },
    });
  }
  log(`Uploaded ${files.length} iPhone screenshots to App Store Connect`);
}

/**
 * Put the build on the version and submit it for review. Apple only accepts this once
 * everything it needs is filled in; whatever is still missing comes back as a needs-action
 * message (the release tracker's checklist shows what to do).
 */
export async function submitForReview(k: AscKey, appId: string, versionId: string, buildId: string, versionString: string, log: Log): Promise<{ versionId: string }> {
  await call(k, "PATCH", `/appStoreVersions/${versionId}/relationships/build`, { data: { type: "builds", id: buildId } });
  log(`Build attached to version ${versionString}`);

  try {
    const sub = await call<{ data: { id: string } }>(k, "POST", "/reviewSubmissions", {
      data: { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: { data: { type: "apps", id: appId } } } },
    });
    await call(k, "POST", "/reviewSubmissionItems", {
      data: {
        type: "reviewSubmissionItems",
        relationships: { reviewSubmission: { data: { type: "reviewSubmissions", id: sub.data.id } }, appStoreVersion: { data: { type: "appStoreVersions", id: versionId } } },
      },
    });
    await call(k, "PATCH", `/reviewSubmissions/${sub.data.id}`, { data: { type: "reviewSubmissions", id: sub.data.id, attributes: { submitted: true } } });
  } catch (e) {
    throw new StepError(
      `The build is in TestFlight and attached to version ${versionString}, but Apple won't take the review submission yet: ${(e as Error).message.replace(/^App Store Connect: /, "")}. Finish the steps below in App Store Connect; this release then submits itself.`,
      true,
    );
  }
  log("Submitted for App Review");
  return { versionId };
}

/** Where a submitted version is now: WAITING_FOR_REVIEW, IN_REVIEW, READY_FOR_SALE, REJECTED… */
export async function versionState(k: AscKey, versionId: string): Promise<string> {
  const r = await call<{ data: Resource<{ appStoreState: string }> }>(k, "GET", `/appStoreVersions/${versionId}?fields[appStoreVersions]=appStoreState`);
  return r.data.attributes.appStoreState;
}
