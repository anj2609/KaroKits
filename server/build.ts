import { randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { copyFile } from "node:fs/promises";
import { basename, relative, resolve, sep } from "node:path";
import type { AscKey } from "./appstore.ts";
import { getSecret, putSecret } from "./vault.ts";
import { removeZipEntries } from "./zip.ts";
import { decodePng, encodePng, pngSize, resizeSquare } from "./png.ts";
import { DATA_DIR, PORTAL_ROOT, SOURCES_ROOT, StepError, run, type Log } from "./util.ts";

/**
 * Turns a kit's Flutter source plus the client's blueprint into signed store builds.
 * Every release builds in its own copy of the source, so the kit folder is never changed.
 */

const FLUTTER = process.env.KK_FLUTTER ?? "flutter";

/** Resolve a kit `source` (relative to app-portal) and make sure it's a Flutter project inside SOURCES_ROOT */
export function resolveSource(source: string, portalRoot: string): string {
  const abs = resolve(portalRoot, source);
  if (abs !== SOURCES_ROOT && !abs.startsWith(SOURCES_ROOT + sep)) throw new StepError(`Kit source ${source} is outside ${SOURCES_ROOT}`);
  if (!existsSync(resolve(abs, "pubspec.yaml"))) throw new StepError(`Kit source ${abs} isn't a Flutter project (no pubspec.yaml)`);
  return abs;
}

export interface BuildInput {
  releaseId: string;
  source: string;
  appName: string;
  appId: string;
  version: string;
  buildNumber: number;
  /** Values the app reads with String.fromEnvironment("KK_…") */
  defines: Record<string, string>;
  /** The client's blueprint; the store app (karokits_app) renders it from assets/karokits/blueprint.json */
  blueprint: Record<string, unknown>;
  log: Log;
}

/** Fresh copy of the kit source for one store build */
async function workspace(i: BuildInput, store: string): Promise<string> {
  const dir = resolve(DATA_DIR, "work", i.releaseId, store);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  // copy the source without build output and caches (plain Node, so it works on Windows too)
  const SKIP = new Set(["build", ".dart_tool", ".git", ".symlinks"]);
  cpSync(i.source, dir, {
    recursive: true,
    filter: (from) => {
      const parts = relative(i.source, from).split(sep);
      return !parts.some((x) => SKIP.has(x)) && !(parts[0] === "ios" && parts[1] === "Pods");
    },
  });
  i.log(`Copied the app source to ${dir}`);
  writeFileSync(resolve(dir, "karokits.defines.json"), JSON.stringify(i.defines, null, 2));
  // Kit apps built on karokits_app read the whole blueprint as an asset
  const assets = resolve(dir, "assets/karokits");
  if (existsSync(assets)) {
    writeFileSync(resolve(assets, "blueprint.json"), JSON.stringify(i.blueprint, null, 2));
    i.log("Wrote the client's blueprint into assets/karokits/blueprint.json");
  }
  await applyIcon(dir, i);
  return dir;
}

/** Where the portal's drawn icon for a release is kept (written by POST /api/releases) */
export const releaseIconFile = (releaseId: string) => resolve(DATA_DIR, "icons", `${releaseId}.png`);

/**
 * The app icon from the client's emoji and colours, resized over every launcher icon the Flutter
 * project has: Android mipmaps and the iOS AppIcon set. The portal draws the 1024px icon in the
 * browser and sends it with the release, so this works on Windows, Linux and macOS; resizing is
 * plain JavaScript (server/png.ts). Releases made without one fall back to server/icon.swift on a Mac.
 */
async function applyIcon(dir: string, i: BuildInput) {
  const app = i.blueprint.app as { icon?: string } | undefined;
  const theme = i.blueprint.theme as { primary?: string; accent?: string } | undefined;
  let master = releaseIconFile(i.releaseId);
  if (!existsSync(master)) {
    if (!app?.icon) return;
    if (process.platform !== "darwin") return i.log("App icon not generated (the portal didn't send one); the kit's own icon is used");
    master = resolve(dir, "karokits-icon.png");
    await run("xcrun", ["swift", resolve(PORTAL_ROOT, "server/icon.swift"), app.icon, theme?.primary ?? "#6D4AFF", theme?.accent ?? "#FF5FA2", master], { log: i.log });
  }
  const img = decodePng(readFileSync(master));
  const iosSet = resolve(dir, "ios/Runner/Assets.xcassets/AppIcon.appiconset");
  const targets = [
    ...["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"].map((d) => `android/app/src/main/res/mipmap-${d}/ic_launcher.png`),
    ...(existsSync(iosSet) ? readdirSync(iosSet).filter((f) => f.endsWith(".png")).map((f) => `ios/Runner/Assets.xcassets/AppIcon.appiconset/${f}`) : []),
  ].filter((f) => existsSync(resolve(dir, f)));
  let done = 0;
  for (const f of targets) {
    const file = resolve(dir, f);
    const size = pngSize(readFileSync(file));
    if (!size) continue;
    writeFileSync(file, encodePng(resizeSquare(img, size.width)));
    done++;
  }
  i.log(`App icon ${app?.icon ?? ""} applied to ${done} launcher icons`);
}

const flutterArgs = (i: BuildInput) => ["--release", "--build-name", i.version, "--build-number", String(i.buildNumber), "--dart-define-from-file", "karokits.defines.json"];

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ------------------------------------------------------------------ */
/* Android                                                             */
/* ------------------------------------------------------------------ */

function patchAndroid(dir: string, i: BuildInput) {
  const gradle = ["android/app/build.gradle.kts", "android/app/build.gradle"].map((f) => resolve(dir, f)).find(existsSync);
  if (!gradle) throw new StepError("No android/app/build.gradle(.kts) in the kit source");
  const g = readFileSync(gradle, "utf8");
  const kts = gradle.endsWith(".kts");
  if (!/applicationId\s*=?\s*"[^"]*"/.test(g)) throw new StepError(`${gradle} has no applicationId to set`);
  writeFileSync(gradle, g.replace(/applicationId\s*=?\s*"[^"]*"/, kts ? `applicationId = "${i.appId}"` : `applicationId "${i.appId}"`));

  const manifest = resolve(dir, "android/app/src/main/AndroidManifest.xml");
  const m = readFileSync(manifest, "utf8");
  const app = m.match(/<application\b[^>]*>/);
  if (!app) throw new StepError("AndroidManifest.xml has no <application> tag");
  const tag = /android:label="[^"]*"/.test(app[0]) ? app[0].replace(/android:label="[^"]*"/, `android:label="${xmlEscape(i.appName)}"`) : app[0].replace("<application", `<application android:label="${xmlEscape(i.appName)}"`);
  writeFileSync(manifest, m.replace(app[0], tag));
  i.log(`Android: applicationId ${i.appId}, label “${i.appName}”`);
}

export async function buildAndroid(i: BuildInput): Promise<string> {
  const dir = await workspace(i, "android");
  patchAndroid(dir, i);
  await run(FLUTTER, ["build", "appbundle", ...flutterArgs(i)], { cwd: dir, log: i.log });
  const aab = resolve(dir, "build/app/outputs/bundle/release/app-release.aab");
  if (!existsSync(aab)) throw new StepError("Flutter finished but no app-release.aab was produced");
  return aab;
}

/**
 * Sign with this app's upload key. The key is made once per app id and kept
 * (password in the vault): Google ties every future update to it.
 */
export async function signAndroid(aab: string, i: BuildInput): Promise<string> {
  const dir = resolve(DATA_DIR, "keystores");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const ks = resolve(dir, `${i.appId}.jks`);
  const secretName = `keystore-${i.appId}`;
  let pass = getSecret(secretName);
  if (!existsSync(ks) || !pass) {
    if (existsSync(ks)) throw new StepError(`The upload keystore for ${i.appId} exists but its password is missing from the vault. Restore server/data/secrets or import the key again.`);
    pass = randomBytes(18).toString("base64url");
    putSecret(secretName, pass);
    await run("keytool", ["-genkeypair", "-keystore", ks, "-alias", "upload", "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000", "-dname", `CN=${i.appName.replace(/[,=+<>#;"\\]/g, " ")}, O=Karo Kits`, "-storepass:env", "KK_KS_PASS", "-keypass:env", "KK_KS_PASS"], {
      env: { KK_KS_PASS: pass },
      log: i.log,
    });
    chmodSync(ks, 0o600);
    i.log(`Created the upload key for ${i.appId}`);
  }

  const out = resolve(DATA_DIR, "artifacts", i.releaseId);
  mkdirSync(out, { recursive: true });
  const signed = resolve(out, `${i.appId}-${i.buildNumber}.aab`);
  await copyFile(aab, signed);
  // Flutter signs release bundles with the debug key; remove that signature before adding ours
  removeZipEntries(signed, (name) => /^META-INF\/([^/]+\.(SF|RSA|EC|DSA)|MANIFEST\.MF)$/i.test(name));
  await run("jarsigner", ["-keystore", ks, "-storepass:env", "KK_KS_PASS", "-sigalg", "SHA256withRSA", "-digestalg", "SHA-256", signed, "upload"], { env: { KK_KS_PASS: pass }, log: i.log });
  const verify = await run("jarsigner", ["-verify", signed]);
  if (!/jar verified/i.test(verify)) throw new StepError("The signed bundle didn't verify");
  i.log(`Signed ${basename(signed)}`);
  return signed;
}

/* ------------------------------------------------------------------ */
/* iOS                                                                 */
/* ------------------------------------------------------------------ */

function patchIos(dir: string, i: BuildInput, teamId: string) {
  const pbx = resolve(dir, "ios/Runner.xcodeproj/project.pbxproj");
  if (!existsSync(pbx)) throw new StepError("No ios/Runner.xcodeproj in the kit source");
  let p = readFileSync(pbx, "utf8");
  const ids = [...p.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = "?([^";]+)"?;/g)].map((m) => m[1]).filter((x) => !x.endsWith(".RunnerTests"));
  const old = ids.sort((a, b) => ids.filter((x) => x === b).length - ids.filter((x) => x === a).length)[0];
  if (!old) throw new StepError("Couldn't find the Runner bundle identifier in project.pbxproj");
  p = p.split(`PRODUCT_BUNDLE_IDENTIFIER = ${old}.RunnerTests;`).join(`PRODUCT_BUNDLE_IDENTIFIER = ${i.appId}.RunnerTests;`);
  p = p.split(`PRODUCT_BUNDLE_IDENTIFIER = ${old};`).join(`PRODUCT_BUNDLE_IDENTIFIER = ${i.appId};`);
  p = p.replace(/DEVELOPMENT_TEAM = [^;]+;/g, `DEVELOPMENT_TEAM = ${teamId};`);
  // iPhone only: an iPad build would make Apple require iPad screenshots too, and the kits are phone apps
  p = p.replace(/TARGETED_DEVICE_FAMILY = "?1,2"?;/g, "TARGETED_DEVICE_FAMILY = 1;");
  writeFileSync(pbx, p);
  i.log(`iOS: bundle ID ${i.appId} (was ${old}), team ${teamId}`);
}

/**
 * Archive with automatic signing, then export with destination "upload": Xcode signs for
 * App Store distribution and sends the build straight to App Store Connect using the API key.
 */
/** Copy the source, set name / bundle id / team, and let Flutter write its iOS config (runs pod install) */
export async function prepareIos(i: BuildInput, teamId: string): Promise<string> {
  const dir = await workspace(i, "ios");
  await run("plutil", ["-replace", "CFBundleDisplayName", "-string", i.appName, resolve(dir, "ios/Runner/Info.plist")], { log: i.log });
  patchIos(dir, i, teamId);
  await run(FLUTTER, ["build", "ios", "--config-only", ...flutterArgs(i)], { cwd: dir, log: i.log });
  return dir;
}

export async function buildAndUploadIos(i: BuildInput, key: AscKey, onArchived: () => void): Promise<void> {
  const dir = await prepareIos(i, key.teamId);

  const p8 = resolve(dir, `AuthKey_${key.keyId}.p8`);
  writeFileSync(p8, key.privateKey, { mode: 0o600 });
  const auth = ["-allowProvisioningUpdates", "-authenticationKeyPath", p8, "-authenticationKeyID", key.keyId, "-authenticationKeyIssuerID", key.issuerId];
  try {
    const archive = resolve(dir, "build/ios/Runner.xcarchive");
    await run("xcodebuild", ["-workspace", "ios/Runner.xcworkspace", "-scheme", "Runner", "-configuration", "Release", "-destination", "generic/platform=iOS", "-archivePath", archive, "archive", ...auth], { cwd: dir, log: i.log });
    onArchived();

    const opts = resolve(dir, "ExportOptions.plist");
    writeFileSync(
      opts,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>${key.teamId}</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
`,
    );
    await run("xcodebuild", ["-exportArchive", "-archivePath", archive, "-exportPath", resolve(dir, "build/ios/export"), "-exportOptionsPlist", opts, ...auth], { cwd: dir, log: i.log });
  } finally {
    rmSync(p8, { force: true });
  }
}

/** Remove a release's build folders (artifacts are kept) */
export function cleanWorkspace(releaseId: string) {
  rmSync(resolve(DATA_DIR, "work", releaseId), { recursive: true, force: true });
}

/* ------------------------------------------------------------------ */
/* Android upload key: import an existing one (apps already on Play)    */
/* ------------------------------------------------------------------ */

const keystoreFile = (appId: string) => resolve(DATA_DIR, "keystores", `${appId}.jks`);

/** SHA-1 and SHA-256 of the upload certificate, as Play Console shows them (App integrity → Upload key) */
export async function uploadKeyInfo(appId: string): Promise<{ exists: boolean; sha1?: string; sha256?: string }> {
  const ks = keystoreFile(appId);
  const pass = getSecret(`keystore-${appId}`);
  if (!existsSync(ks) || !pass) return { exists: false };
  const out = await run("keytool", ["-list", "-v", "-keystore", ks, "-alias", "upload", "-storepass:env", "KK_KS_PASS"], { env: { KK_KS_PASS: pass } });
  return { exists: true, sha1: /SHA1:\s*([0-9A-F:]+)/i.exec(out)?.[1], sha256: /SHA256:\s*([0-9A-F:]+)/i.exec(out)?.[1] };
}

/**
 * Bring in the upload key of an app that's already on Google Play, so updates are signed with it
 * (Google rejects updates signed with any other key). The key is copied into this server's own
 * keystore under the alias "upload" with a new random password kept in the vault; the client's
 * file and passwords aren't kept.
 */
export async function importUploadKey(o: { appId: string; keystore: Buffer; storePassword: string; alias?: string; keyPassword?: string; replace?: boolean }): Promise<{ sha1?: string; sha256?: string; alias: string }> {
  const dir = resolve(DATA_DIR, "keystores");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const ks = keystoreFile(o.appId);
  if (existsSync(ks) && !o.replace) throw new StepError(`There's already an upload key for ${o.appId}. Replacing it means Google will refuse updates signed with the old one, so confirm the replacement to go ahead.`);
  if (!o.storePassword) throw new StepError("Enter the keystore password");
  const tmp = mkdtempSync(resolve(tmpdir(), "kk-key-"));
  try {
    const src = resolve(tmp, "in.keystore");
    writeFileSync(src, o.keystore, { mode: 0o600 });
    // Which aliases are in it (and is the password right?)
    let listing: string;
    try {
      listing = await run("keytool", ["-list", "-keystore", src, "-storepass:env", "KK_SRC_PASS"], { env: { KK_SRC_PASS: o.storePassword } });
    } catch (e) {
      const msg = (e as Error).message;
      throw new StepError(/password was incorrect|keystore password/i.test(msg) ? "The keystore password is wrong" : /Invalid keystore format|Unrecognized/i.test(msg) ? "That file isn't a Java keystore (.jks or .keystore)" : `Couldn't open the keystore: ${msg}`);
    }
    // "mykey, Dec 11, 2026, PrivateKeyEntry," (the date has its own commas)
    const aliases = [...listing.matchAll(/^([^,\n]+),.*\bPrivateKeyEntry/gim)].map((m) => m[1].trim());
    if (!aliases.length) throw new StepError("The keystore has no private key in it");
    const alias = o.alias?.trim() || (aliases.length === 1 ? aliases[0] : "");
    if (!alias) throw new StepError(`The keystore has several keys (${aliases.join(", ")}). Enter the alias of the upload key.`);
    if (!aliases.some((a) => a.toLowerCase() === alias.toLowerCase())) throw new StepError(`No key called “${alias}” in that keystore. It has: ${aliases.join(", ")}`);

    const pass = randomBytes(18).toString("base64url");
    const dest = resolve(tmp, "out.jks");
    try {
      await run(
        "keytool",
        ["-importkeystore", "-noprompt", "-srckeystore", src, "-srcstorepass:env", "KK_SRC_PASS", "-srcalias", alias, "-srckeypass:env", "KK_SRC_KEYPASS", "-destkeystore", dest, "-deststoretype", "PKCS12", "-deststorepass:env", "KK_KS_PASS", "-destkeypass:env", "KK_KS_PASS", "-destalias", "upload"],
        { env: { KK_SRC_PASS: o.storePassword, KK_SRC_KEYPASS: o.keyPassword || o.storePassword, KK_KS_PASS: pass } },
      );
    } catch (e) {
      throw new StepError(/password|Cannot recover key/i.test((e as Error).message) ? "The key password is wrong (leave it empty if it's the same as the keystore password)" : `Couldn't copy the key: ${(e as Error).message}`);
    }
    if (existsSync(ks)) copyFileSync(ks, `${ks}.replaced-${Date.now()}`);
    copyFileSync(dest, ks);
    chmodSync(ks, 0o600);
    putSecret(`keystore-${o.appId}`, pass);
    const info = await uploadKeyInfo(o.appId);
    return { alias, sha1: info.sha1, sha256: info.sha256 };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
