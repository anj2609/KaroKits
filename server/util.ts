import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, dirname, extname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** app-portal/ */
export const PORTAL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** Where server state lives: releases, connections, encrypted secrets, keystores, build workspaces */
export const DATA_DIR = resolve(process.env.KK_DATA_DIR ?? resolve(PORTAL_ROOT, "server/data"));
/** Kit source folders must sit inside this folder (default: the folder that holds app-portal) */
export const SOURCES_ROOT = resolve(process.env.KK_SOURCES_ROOT ?? resolve(PORTAL_ROOT, ".."));

export type Log = (line: string) => void;

const IS_WIN = process.platform === "win32";

/**
 * Find a command the way the shell would, on any OS: an absolute path, or a search of PATH
 * (on Windows also trying PATHEXT, so "flutter" finds flutter.bat). Undefined when it isn't installed.
 */
export function findCommand(cmd: string): string | undefined {
  const isFile = (p: string) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  };
  const exts = IS_WIN && !extname(cmd) ? (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean) : [""];
  if (isAbsolute(cmd) || cmd.includes("/") || (IS_WIN && cmd.includes("\\"))) return exts.map((e) => cmd + e).find(isFile);
  for (const dir of (process.env.PATH ?? process.env.Path ?? "").split(delimiter).filter(Boolean))
    for (const e of exts) {
      const p = resolve(dir, cmd + e);
      if (isFile(p)) return p;
    }
  return undefined;
}

export const hasCommand = (cmd: string) => !!findCommand(cmd);

/** Quote one argument for cmd.exe; refuses characters cmd.exe would still expand inside quotes */
export function cmdQuote(arg: string) {
  if (/["%!\r\n]/.test(arg)) throw new StepError(`Can't pass ${JSON.stringify(arg.slice(0, 40))} to a .bat/.cmd tool on Windows (it contains " % ! or a line break)`);
  return /[\s&|<>^()]/.test(arg) || arg === "" ? `"${arg}"` : arg;
}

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
    const env = { ...process.env, ...opts.env };
    // Windows can't start .bat/.cmd files (flutter.bat) without cmd.exe, so those go through it, quoted
    const found = IS_WIN ? findCommand(cmd) : undefined;
    const viaShell = !!found && /\.(bat|cmd)$/i.test(found);
    let child;
    try {
      child = viaShell
        ? spawn([cmdQuote(found!), ...args.map(cmdQuote)].join(" "), { cwd: opts.cwd, env, shell: true, windowsHide: true })
        : spawn(found ?? cmd, args, { cwd: opts.cwd, env, windowsHide: true });
    } catch (e) {
      return fail(e instanceof StepError ? e : new StepError(`${cmd} could not start: ${(e as Error).message}`));
    }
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
