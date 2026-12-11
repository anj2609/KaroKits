import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { StepError, type Log } from "./util.ts";

/**
 * Google Play Developer API (androidpublisher v3), called directly over REST.
 * Auth is a service account invited to the client's Play Console with release permission.
 */

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const UPLOAD = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications";

export function parseServiceAccount(json: string): ServiceAccount {
  let sa: Partial<ServiceAccount> & { type?: string };
  try {
    sa = JSON.parse(json);
  } catch {
    throw new StepError("That isn't a valid JSON key file. Download the service account key as JSON from Google Cloud.");
  }
  if (sa.type !== "service_account" || !sa.client_email || !sa.private_key) {
    throw new StepError("That JSON file isn't a service account key (it needs type, client_email and private_key).");
  }
  return sa as ServiceAccount;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

const tokens = new Map<string, { token: string; exp: number }>();

async function accessToken(sa: ServiceAccount): Promise<string> {
  const hit = tokens.get(sa.client_email);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const now = Math.floor(Date.now() / 1000);
  const aud = sa.token_uri ?? "https://oauth2.googleapis.com/token";
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(
    JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud, iat: now, exp: now + 3600 }),
  )}`;
  let sig: string;
  try {
    sig = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  } catch {
    throw new StepError("The service account's private key could not be read. Download a fresh JSON key.");
  }
  const res = await fetch(aud, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  const body = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !body.access_token) throw new StepError(`Google refused the service account: ${body.error_description ?? body.error ?? res.status}`);
  tokens.set(sa.client_email, { token: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 });
  return body.access_token;
}

async function call<T>(sa: ServiceAccount, method: string, url: string, body?: unknown, raw?: { data: Buffer; type: string }): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${await accessToken(sa)}`,
      ...(raw ? { "content-type": raw.type } : body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: raw ? new Uint8Array(raw.data) : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const msg: string = json?.error?.message ?? text ?? String(res.status);
    throw Object.assign(new StepError(explain(res.status, msg), needsHuman(res.status, msg)), { status: res.status, apiMessage: msg });
  }
  return json as T;
}

/** Turn Play API errors into what the client has to do */
function explain(status: number, msg: string) {
  if (status === 404 && /package not found/i.test(msg)) return "This app isn't in your Play Console yet. Create it there and upload the first release by hand (download the signed .aab below); every release after that is automatic.";
  if (status === 403 || /permission/i.test(msg)) return `The service account can't release this app. In Play Console → Users and permissions, give it “Release apps to testing tracks” and “Release to production”. (${msg})`;
  if (/draft app/i.test(msg)) return "The app is still a draft in Play Console. Finish the store listing, content rating and data safety forms there first.";
  return `Google Play: ${msg}`;
}
const needsHuman = (status: number, msg: string) => status === 404 || status === 403 || /draft app|permission/i.test(msg);

/** Check the key works, and (with a package name) that the service account can open edits for that app */
export async function verifyPlay(sa: ServiceAccount, packageName?: string): Promise<{ appFound?: boolean; message: string }> {
  await accessToken(sa);
  if (!packageName) return { message: `Signed in as ${sa.client_email}` };
  try {
    const edit = await call<{ id: string }>(sa, "POST", `${API}/${packageName}/edits`, {});
    await call(sa, "DELETE", `${API}/${packageName}/edits/${edit.id}`);
    return { appFound: true, message: `${packageName} found in Play Console` };
  } catch (e) {
    if ((e as { status?: number }).status === 404) return { appFound: false, message: explain(404, "package not found") };
    throw e;
  }
}

/** The next versionCode: one above every bundle already uploaded for this app */
export async function nextVersionCode(sa: ServiceAccount, packageName: string): Promise<number> {
  const edit = await call<{ id: string }>(sa, "POST", `${API}/${packageName}/edits`, {});
  try {
    const list = await call<{ bundles?: { versionCode: number }[] }>(sa, "GET", `${API}/${packageName}/edits/${edit.id}/bundles`);
    return Math.max(0, ...(list.bundles ?? []).map((b) => b.versionCode)) + 1;
  } finally {
    await call(sa, "DELETE", `${API}/${packageName}/edits/${edit.id}`).catch(() => undefined);
  }
}

/** Listing graphics: phone screenshots (1080×2160), the 1024×500 feature graphic and the 512×512 icon */
export interface PlayImages {
  phone: string[];
  graphic?: string;
  icon?: Buffer;
}

/** Replace each image type on the listing (delete the old ones, upload the new) inside the open edit */
async function putImages(sa: ServiceAccount, upload: string, listing: string, img: PlayImages, log: Log) {
  const put = async (type: string, files: Buffer[]) => {
    if (!files.length) return;
    await call(sa, "DELETE", `${listing}/${type}`);
    for (const data of files) await call(sa, "POST", `${upload}/${type}?uploadType=media`, undefined, { data, type: "image/png" });
  };
  await put("phoneScreenshots", await Promise.all(img.phone.map((f) => readFile(f))));
  if (img.graphic) await put("featureGraphic", [await readFile(img.graphic)]);
  if (img.icon) await put("icon", [img.icon]);
  log(`Listing graphics updated: ${img.phone.length} screenshots${img.graphic ? ", feature graphic" : ""}${img.icon ? ", icon" : ""}`);
}

export interface PlayListing {
  title: string;
  shortDescription: string;
  fullDescription: string;
}

/**
 * One edit: upload the bundle, put it on the track, update the en-US listing, commit.
 * Draft apps (never published) only accept draft releases, so that is retried automatically.
 */
export async function publishBundle(
  sa: ServiceAccount,
  o: { packageName: string; aab: string; track: string; releaseName: string; listing?: PlayListing; images?: PlayImages; log: Log },
): Promise<{ versionCode: number; status: string }> {
  const { packageName, log } = o;
  const edit = await call<{ id: string }>(sa, "POST", `${API}/${packageName}/edits`, {});
  const base = `${API}/${packageName}/edits/${edit.id}`;
  try {
    log(`Uploading ${basename(o.aab)} to Google Play…`);
    const bundle = await call<{ versionCode: number }>(sa, "POST", `${UPLOAD}/${packageName}/edits/${edit.id}/bundles?uploadType=media`, undefined, {
      data: await readFile(o.aab),
      type: "application/octet-stream",
    });
    log(`Uploaded versionCode ${bundle.versionCode}`);

    if (o.listing) {
      await call(sa, "PUT", `${base}/listings/en-US`, { language: "en-US", title: o.listing.title.slice(0, 30), shortDescription: o.listing.shortDescription.slice(0, 80), fullDescription: o.listing.fullDescription.slice(0, 4000) });
      log("Store listing (en-US) updated");
    }
    if (o.images) await putImages(sa, `${UPLOAD}/${packageName}/edits/${edit.id}/listings/en-US`, `${base}/listings/en-US`, o.images, log);

    const setTrack = (status: string) =>
      call(sa, "PUT", `${base}/tracks/${o.track}`, { track: o.track, releases: [{ name: o.releaseName, versionCodes: [String(bundle.versionCode)], status }] });
    let status = "completed";
    try {
      await setTrack(status);
    } catch (e) {
      if (!/draft/i.test((e as { apiMessage?: string }).apiMessage ?? "")) throw e;
      status = "draft";
      log("The app is still a draft in Play Console, so this release is saved as a draft");
      await setTrack(status);
    }
    await call(sa, "POST", `${base}:commit`);
    log(`Committed: ${o.track} track, release ${status}`);
    return { versionCode: bundle.versionCode, status };
  } catch (e) {
    await call(sa, "DELETE", base).catch(() => undefined);
    throw e;
  }
}

/** Listing words and graphics only (no new build), for an app whose first release was uploaded by hand */
export async function publishListing(sa: ServiceAccount, o: { packageName: string; listing?: PlayListing; images?: PlayImages; log: Log }) {
  const edit = await call<{ id: string }>(sa, "POST", `${API}/${o.packageName}/edits`, {});
  const base = `${API}/${o.packageName}/edits/${edit.id}`;
  try {
    if (o.listing)
      await call(sa, "PUT", `${base}/listings/en-US`, { language: "en-US", title: o.listing.title.slice(0, 30), shortDescription: o.listing.shortDescription.slice(0, 80), fullDescription: o.listing.fullDescription.slice(0, 4000) });
    if (o.images) await putImages(sa, `${UPLOAD}/${o.packageName}/edits/${edit.id}/listings/en-US`, `${base}/listings/en-US`, o.images, o.log);
    await call(sa, "POST", `${base}:commit`);
    o.log("Store listing and graphics sent to Google Play");
  } catch (e) {
    await call(sa, "DELETE", base).catch(() => undefined);
    throw e;
  }
}

/**
 * Roll out a release that was saved as a draft (Google only allows drafts until the app's
 * first publish in Play Console). "still-draft" means Google still refuses; "gone" means
 * there's no draft with that versionCode any more (the client rolled it out themselves).
 */
export async function promoteDraft(sa: ServiceAccount, packageName: string, versionCode: number, log: Log): Promise<"rolled-out" | "still-draft" | "gone"> {
  const edit = await call<{ id: string }>(sa, "POST", `${API}/${packageName}/edits`, {});
  const base = `${API}/${packageName}/edits/${edit.id}`;
  try {
    const { tracks = [] } = await call<{ tracks?: { track: string; releases?: { name?: string; versionCodes?: string[]; status: string }[] }[] }>(sa, "GET", `${base}/tracks`);
    const t = tracks.find((x) => x.releases?.some((rel) => rel.status === "draft" && rel.versionCodes?.includes(String(versionCode))));
    if (!t) {
      await call(sa, "DELETE", base);
      return "gone";
    }
    const releases = t.releases!.map((rel) => (rel.status === "draft" && rel.versionCodes?.includes(String(versionCode)) ? { ...rel, status: "completed" } : rel));
    await call(sa, "PUT", `${base}/tracks/${t.track}`, { track: t.track, releases });
    await call(sa, "POST", `${base}:commit`);
    log(`Rolled out versionCode ${versionCode} on the ${t.track} track`);
    return "rolled-out";
  } catch (e) {
    await call(sa, "DELETE", base).catch(() => undefined);
    if (/draft/i.test((e as { apiMessage?: string }).apiMessage ?? "")) return "still-draft";
    throw e;
  }
}
