// Bundles the plugin into dist/: plugin.json and one ES module, index.js. Matrix installs
// that folder, or a zip of it (scripts/zip.mjs).
import { build } from "esbuild";
import { copyFile, mkdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist");
await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: true,
  legalComments: "none",
  logLevel: "info",
});
await copyFile("plugin.json", "dist/plugin.json");
