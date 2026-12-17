// Intent: the released parts list identifies the bundled runtime, eye finder and exact face model.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url)));
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const model = readFileSync(new URL("../dist/renderer/models/face_landmarker.task", import.meta.url));

test("the CycloneDX parts list records the locked runtime and eye finder", () => {
  const output = execFileSync(process.execPath, ["scripts/write-sbom.mjs"], { cwd: root, encoding: "utf8" });
  const sbom = JSON.parse(output);
  assert.equal(sbom.bomFormat, "CycloneDX");
  assert.equal(sbom.metadata.component.version, manifest.version);
  const electron = sbom.components.find((component) => component.name === "electron");
  const vision = sbom.components.find((component) => component.name === "@mediapipe/tasks-vision");
  const face = sbom.components.find((component) => component.name === "face_landmarker.task");
  assert.ok(electron, "the runtime is listed");
  assert.ok(vision, "the eye finder is listed");
  assert.ok(face, "the face model is listed");
  assert.equal(electron.version, lock.packages["node_modules/electron"].version);
  assert.equal(vision.version, lock.packages["node_modules/@mediapipe/tasks-vision"].version);
  assert.equal(face.hashes[0].alg, "SHA-256");
  assert.equal(face.hashes[0].content, createHash("sha256").update(model).digest("hex"));
});

test("the parts list uses the manifest version for a release candidate", () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), "desk-check-sbom-"));
  try {
    mkdirSync(path.join(scratch, "scripts"));
    mkdirSync(path.join(scratch, "dist/renderer/models"), { recursive: true });
    copyFileSync(path.join(root, "scripts/write-sbom.mjs"), path.join(scratch, "scripts/write-sbom.mjs"));
    copyFileSync(path.join(root, "package-lock.json"), path.join(scratch, "package-lock.json"));
    copyFileSync(path.join(root, "dist/renderer/models/face_landmarker.task"), path.join(scratch, "dist/renderer/models/face_landmarker.task"));
    writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ ...manifest, version: "0.1.0-rc.1" }));
    const output = execFileSync(process.execPath, ["scripts/write-sbom.mjs"], { cwd: scratch, encoding: "utf8" });
    assert.equal(JSON.parse(output).metadata.component.version, "0.1.0-rc.1");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
