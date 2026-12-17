import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

const lock = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url), "utf8"));
const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const model = await readFile(new URL("../dist/renderer/models/face_landmarker.task", import.meta.url));
const pkg = (name) => {
  const entry = lock.packages[`node_modules/${name}`];
  if (!entry?.version) throw new Error(`Missing locked package ${name}`);
  return { type: "library", name, version: entry.version, purl: `pkg:npm/${name.replace("@", "%40")}@${entry.version}` };
};
const bom = {
  bomFormat: "CycloneDX",
  specVersion: "1.6",
  serialNumber: `urn:uuid:${randomUUID()}`,
  version: 1,
  metadata: { component: { type: "application", name: manifest.name, version: manifest.version } },
  components: [
    pkg("electron"),
    pkg("@mediapipe/tasks-vision"),
    { type: "file", name: "face_landmarker.task", hashes: [{ alg: "SHA-256", content: createHash("sha256").update(model).digest("hex") }] },
  ],
};
console.log(JSON.stringify(bom, null, 2));
