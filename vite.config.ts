import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { spawn, type ChildProcess } from "node:child_process";
import { connect } from "node:net";

/**
 * npm run dev also starts the publishing server (server/index.ts) when it isn't already running,
 * so Go live never finds it switched off. Set KK_NO_SERVER=1 to start only the portal.
 */
function publishingServer(): Plugin {
  let child: ChildProcess | undefined;
  const running = () =>
    new Promise<boolean>((ok) => {
      const s = connect(Number(process.env.KK_PORT ?? 8787), "127.0.0.1");
      s.once("connect", () => (s.destroy(), ok(true)));
      s.once("error", () => ok(false));
    });
  return {
    name: "karo-kits-publishing-server",
    apply: "serve",
    async configureServer() {
      if (process.env.KK_NO_SERVER || (await running())) return;
      child = spawn(process.execPath, ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", "server/index.ts"], { cwd: import.meta.dirname, stdio: "inherit" });
      const stop = () => child?.kill();
      process.once("exit", stop);
      process.once("SIGINT", () => (stop(), process.exit(0)));
      process.once("SIGTERM", () => (stop(), process.exit(0)));
    },
  };
}

export default defineConfig({
  plugins: [react(), publishingServer()],
  // ship kit manifests as JSON.parse("…") strings: browsers parse JSON far faster than object literals
  json: { stringify: true },
  server: {
    port: 5180,
    // the publishing server (npm run server) holds store keys and runs builds; the portal talks to it at /api
    proxy: { "/api": { target: "http://127.0.0.1:8787", changeOrigin: false } },
  },
  build: {
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      output: {
        // separate, long-cached chunks: libraries and the kit catalogue change far less often than app code
        advancedChunks: {
          groups: [
            { name: "vendor", test: /node_modules[\\/](react|react-dom|scheduler|motion|framer-motion|motion-dom|motion-utils)[\\/]/ },
            { name: "catalog", test: /[\\/]catalog[\\/][^\\/]+[\\/](app|engine)\.json$/ },
          ],
        },
      },
    },
  },
});
