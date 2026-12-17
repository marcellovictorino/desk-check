import { extractFile } from "@electron/asar";
import { readFile } from "node:fs/promises";
import path from "node:path";

const archive = process.argv[2];
if (!archive) throw new Error("Pass the packaged app.asar path");
for (const name of [
  "dist/renderer/panel.js",
  "dist/renderer/mediapipe/vision_wasm_internal.js",
  "dist/renderer/mediapipe/vision_wasm_internal.wasm",
  "dist/renderer/models/face_landmarker.task",
]) {
  const built = await readFile(new URL(`../${name}`, import.meta.url));
  if (!extractFile(archive, path.normalize(name)).equals(built)) throw new Error(`Packaged ${name} differs from the built file`);
  console.log(`Packaged ${name} matches the built file`);
}
