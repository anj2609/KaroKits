import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DATA_DIR } from "./util.ts";

/**
 * Store credentials (Play service account, App Store Connect key, keystore passwords)
 * encrypted with AES-256-GCM. The master key comes from KK_MASTER_KEY (base64, 32 bytes)
 * or, when that is not set, a key file created once at server/data/master.key (mode 0600).
 * Secrets never go back to the browser.
 */

const SECRETS_DIR = resolve(DATA_DIR, "secrets");

function masterKey(): Buffer {
  const env = process.env.KK_MASTER_KEY;
  if (env) {
    const k = Buffer.from(env, "base64");
    if (k.length !== 32) throw new Error("KK_MASTER_KEY must be 32 bytes, base64-encoded");
    return k;
  }
  const file = resolve(DATA_DIR, "master.key");
  if (!existsSync(file)) {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(file, randomBytes(32).toString("base64"), { mode: 0o600 });
  }
  return Buffer.from(readFileSync(file, "utf8").trim(), "base64");
}

const safeName = (name: string) => {
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) throw new Error(`Bad secret name: ${name}`);
  return resolve(SECRETS_DIR, `${name}.enc`);
};

export function putSecret(name: string, value: string) {
  mkdirSync(SECRETS_DIR, { recursive: true, mode: 0o700 });
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", masterKey(), iv);
  const body = Buffer.concat([c.update(value, "utf8"), c.final()]);
  writeFileSync(safeName(name), Buffer.concat([iv, c.getAuthTag(), body]).toString("base64"), { mode: 0o600 });
}

export function getSecret(name: string): string | undefined {
  const file = safeName(name);
  if (!existsSync(file)) return undefined;
  const raw = Buffer.from(readFileSync(file, "utf8"), "base64");
  const d = createDecipheriv("aes-256-gcm", masterKey(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

export function deleteSecret(name: string) {
  rmSync(safeName(name), { force: true });
}
