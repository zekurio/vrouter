import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { mockApi } from "./mock/plugin.ts";

// VROUTER_MOCK serves the management API from fixtures instead of a running
// vrouter: "1" for a populated instance, "empty" for a fresh one.
const mock = process.env["VROUTER_MOCK"] ?? "";

export default defineConfig({
  plugins: [solid(), tailwindcss(), mock ? mockApi(mock) : null],
  // One copy of the core, shared with the entries the app imports itself.
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
  server: {
    proxy: mock
      ? {}
      : {
          // Keep the browser's Host so management requests pass same-origin checks.
          "/api": { target: "http://127.0.0.1:8080", changeOrigin: false },
          "/v1": "http://127.0.0.1:8080",
        },
  },
});
