import { createPrivateKey, sign } from "node:crypto";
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

/**
 * Put the build on an App Store version and submit it for review.
 * Apple only accepts this once the version's metadata is complete (description, screenshots,
 * privacy answers, age rating…). For a first release those are filled in by hand once in
 * App Store Connect, so Apple's reason comes back as a needs-action message.
 */
export async function submitForReview(k: AscKey, appId: string, buildId: string, versionString: string, log: Log): Promise<{ versionId: string }> {
  const versions = await call<{ data: Resource<{ versionString: string; appStoreState: string }>[] }>(
    k,
    "GET",
    `/apps/${appId}/appStoreVersions?filter[platform]=IOS&filter[appStoreState]=${EDITABLE.join(",")}&limit=5`,
  );
  let version = versions.data[0];
  if (!version) {
    const r = await call<{ data: Resource<{ versionString: string; appStoreState: string }> }>(k, "POST", "/appStoreVersions", {
      data: { type: "appStoreVersions", attributes: { platform: "IOS", versionString }, relationships: { app: { data: { type: "apps", id: appId } } } },
    });
    version = r.data;
    log(`Created App Store version ${versionString}`);
  } else if (version.attributes.versionString !== versionString) {
    await call(k, "PATCH", `/appStoreVersions/${version.id}`, { data: { type: "appStoreVersions", id: version.id, attributes: { versionString } } });
  }
  await call(k, "PATCH", `/appStoreVersions/${version.id}/relationships/build`, { data: { type: "builds", id: buildId } });
  log(`Build attached to version ${versionString}`);

  try {
    const sub = await call<{ data: { id: string } }>(k, "POST", "/reviewSubmissions", {
      data: { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: { data: { type: "apps", id: appId } } } },
    });
    await call(k, "POST", "/reviewSubmissionItems", {
      data: {
        type: "reviewSubmissionItems",
        relationships: { reviewSubmission: { data: { type: "reviewSubmissions", id: sub.data.id } }, appStoreVersion: { data: { type: "appStoreVersions", id: version.id } } },
      },
    });
    await call(k, "PATCH", `/reviewSubmissions/${sub.data.id}`, { data: { type: "reviewSubmissions", id: sub.data.id, attributes: { submitted: true } } });
  } catch (e) {
    throw new StepError(
      `The build is in TestFlight and attached to version ${versionString}, but Apple wouldn't take the review submission yet: ${(e as Error).message.replace(/^App Store Connect: /, "")}. Fill in what's missing in App Store Connect → the app → iOS App ${versionString}, then press Submit for Review there (later releases go through automatically).`,
      true,
    );
  }
  log("Submitted for App Review");
  return { versionId: version.id };
}

/** Where a submitted version is now: WAITING_FOR_REVIEW, IN_REVIEW, READY_FOR_SALE, REJECTED… */
export async function versionState(k: AscKey, versionId: string): Promise<string> {
  const r = await call<{ data: Resource<{ appStoreState: string }> }>(k, "GET", `/appStoreVersions/${versionId}?fields[appStoreVersions]=appStoreState`);
  return r.data.attributes.appStoreState;
}
