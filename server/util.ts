import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** app-portal/ */
export const PORTAL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** Where server state lives: releases, connections, encrypted secrets, keystores, build workspaces */
export const DATA_DIR = resolve(process.env.KK_DATA_DIR ?? resolve(PORTAL_ROOT, "server/data"));
/** Kit source folders must sit inside this folder (default: the folder that holds app-portal) */
export const SOURCES_ROOT = resolve(process.env.KK_SOURCES_ROOT ?? resolve(PORTAL_ROOT, ".."));

export type Log = (line: string) => void;

export class StepError extends Error {
  /** true when a person has to do something (in a store console) before this can go on */
  needsAction: boolean;
  constructor(message: string, needsAction = false) {
    super(message);
    this.needsAction = needsAction;
  }
}

/**
 * Run a command, streaming its output to `log` line by line.
 * `secrets` are masked out of everything logged and of the error message.
 */
export function run(cmd: string, args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; log?: Log; secrets?: string[] } = {}): Promise<string> {
  const mask = (s: string) => (opts.secrets ?? []).filter(Boolean).reduce((acc, sec) => acc.split(sec).join("•••"), s);
  opts.log?.(`$ ${mask([cmd, ...args].join(" "))}`);
  return new Promise((done, fail) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env } });
    let out = "";
    let tail: string[] = [];
    const onData = (buf: Buffer) => {
      const text = buf.toString();
      out += text;
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const l = mask(line);
        opts.log?.(l);
        tail = [...tail.slice(-24), l];
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", (e) => fail(new StepError(`${cmd} could not start: ${e.message}`)));
    child.on("close", (code) => {
      if (code === 0) done(out);
      else fail(new StepError(`${cmd} exited with code ${code}\n${tail.slice(-12).join("\n")}`));
    });
  });
}

export function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "") || "app";
}

/** One id that is valid as both an Android package name and an iOS bundle id:
 *  2+ dot-separated parts of letters and digits (Android forbids "-", Apple forbids "_") */
export const APP_ID_RE = /^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
