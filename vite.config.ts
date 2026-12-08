import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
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
