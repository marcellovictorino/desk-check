// Builds the app into dist/: the main process, the panel's preload and script, the page, the eye
// finder's WebAssembly and the face model, all served from the app's own files at run time.
import { build } from "esbuild";
import { access, cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const here = path.join(import.meta.dirname, "..");
const dist = path.join(here, "dist");
const model = path.join(here, "assets", "face_landmarker.task");

await access(model).catch(() => {
  throw new Error("The face model is missing; run npm run fetch-model first.");
});
await rm(dist, { recursive: true, force: true });

const node = { bundle: true, platform: "node", format: "cjs", target: "node22", external: ["electron"], logLevel: "warning" };
await build({ ...node, entryPoints: [path.join(here, "src/main/main.ts")], outfile: path.join(dist, "main.cjs") });
await build({ ...node, entryPoints: [path.join(here, "src/main/preload.ts")], outfile: path.join(dist, "preload.cjs") });
await build({
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "chrome130",
  entryPoints: [path.join(here, "src/renderer/panel.ts")],
  outfile: path.join(dist, "renderer", "panel.js"),
  logLevel: "warning",
});

const renderer = path.join(dist, "renderer");
await cp(path.join(here, "src/renderer/index.html"), path.join(renderer, "index.html"));
await cp(path.join(here, "src/renderer/panel.css"), path.join(renderer, "panel.css"));
const wasm = path.join(here, "node_modules/@mediapipe/tasks-vision/wasm");
await mkdir(path.join(renderer, "mediapipe"), { recursive: true });
for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  await cp(path.join(wasm, name), path.join(renderer, "mediapipe", name));
}
await mkdir(path.join(renderer, "models"), { recursive: true });
await cp(model, path.join(renderer, "models", "face_landmarker.task"));
await mkdir(path.join(dist, "assets"), { recursive: true });
for (const name of ["tray.png", "tray@2x.png"]) await cp(path.join(here, "assets", name), path.join(dist, "assets", name));
console.log("Built dist/");
