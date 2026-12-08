import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

/**
 * A Chromium browser for the headless UI audits, on macOS, Windows or Linux.
 * Set CHROME to use a specific one. Microsoft Edge works too (it's Chromium).
 */
export function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const env = process.env;
  const candidates =
    process.platform === "darwin"
      ? [
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          "/Applications/Chromium.app/Contents/MacOS/Chromium",
          "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ]
      : process.platform === "win32"
        ? [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA]
            .filter(Boolean)
            .flatMap((base) => [join(base, "Google", "Chrome", "Application", "chrome.exe"), join(base, "Microsoft", "Edge", "Application", "msedge.exe")])
        : ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"].flatMap((name) =>
            (env.PATH ?? "").split(delimiter).filter(Boolean).map((dir) => join(dir, name)),
          );
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error("No Chrome, Chromium or Edge found. Install one, or set CHROME to its path.");
  return found;
}
