// Downloads MediaPipe's face landmark model once, at build time, and checks it is the expected file.
// The app bundles it and never downloads anything when it runs.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const url = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const sha256 = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff";
const file = path.join(import.meta.dirname, "..", "assets", "face_landmarker.task");

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

const existing = await readFile(file).catch(() => null);
if (existing && digest(existing) === sha256) {
  console.log(`Model already present: ${path.relative(process.cwd(), file)}`);
} else {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download the model: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const got = digest(bytes);
  if (got !== sha256) throw new Error(`The downloaded model has checksum ${got}, expected ${sha256}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  console.log(`Downloaded and checked the model: ${path.relative(process.cwd(), file)}`);
}
