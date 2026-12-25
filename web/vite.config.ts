import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { mockApi } from "./mock/plugin.ts";

// VROUTER_MOCK serves the management API from fixtures instead of a running
// vrouter: "1" for a populated instance, "empty" for a fresh one.
const mock = process.env["VROUTER_MOCK"] ?? "";

async function compress(file: string) {
  const body = await readFile(file);
  const [br, gz] = await Promise.all([
    promisify(brotliCompress)(body, {
      params: { [constants.BROTLI_PARAM_SIZE_HINT]: body.length },
    }),
    promisify(gzip)(body, { level: 9 }),
  ]);
  await Promise.all([writeFile(`${file}.br`, br), writeFile(`${file}.gz`, gz)]);
  await rm(file);
}

// Leaves the built scripts and styles in dist/assets compressed only, as
// name.br and name.gz. The binary embeds them that way and serves whichever
// the browser takes; internal/gateway/management.go unpacks them for a client
// that takes neither.
function compressAssets(): Plugin {
  let dir = "";
  return {
    name: "vrouter-compress-assets",
    apply: "build",
    configResolved(config) {
      dir = path.join(config.root, config.build.outDir, "assets");
    },
    async closeBundle() {
      const files = await readdir(dir);
      await Promise.all(
        files
          .filter((name) => /\.(?:css|js)$/u.test(name))
          .map((name) => compress(path.join(dir, name))),
      );
    },
  };
}

export default defineConfig({
  plugins: [
    solid(),
    tailwindcss(),
    mock ? mockApi(mock) : null,
    compressAssets(),
  ],
  // One copy of the core, shared with the entries the app imports itself.
  optimizeDeps: { exclude: ["@ui-sdk/core"] },
  build: {
    rolldownOptions: {
      output: {
        // The libraries the shell needs keep their address, and so stay in
        // the browser's cache, when only the app changes. What the pages share
        // is one script too, rather than a dozen of a few kilobytes each.
        codeSplitting: {
          groups: [
            {
              name: "vendor",
              tags: ["$initial"],
              test: /node_modules.*\.jsx?$/u,
              priority: 2,
            },
            {
              name: "shell",
              tags: ["$initial"],
              test: /\.tsx?$/u,
              priority: 2,
            },
            {
              name: "shared",
              test: /\.[jt]sx?$/u,
              minShareCount: 2,
              priority: 1,
            },
          ],
        },
      },
    },
  },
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
