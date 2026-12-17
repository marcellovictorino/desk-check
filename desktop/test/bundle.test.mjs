// Intent: the released model and eye-finder files must match the files named by the component inventory.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, openSync, closeSync, readSync, rmSync, writeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { getRawHeader, statFile } from "@electron/asar";

const archive = process.env.DESK_CHECK_ASAR;
const root = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(path.join(os.tmpdir(), "desk-check-archive-test-"));
after(() => rmSync(temp, { recursive: true, force: true }));
const check = (target) => spawnSync(process.execPath, ["scripts/check-bundle.mjs", target], { cwd: root, encoding: "utf8" });

test("the packaged eye finder matches the build", () => {
  assert.ok(archive, "DESK_CHECK_ASAR must name the packaged archive");
  const result = check(archive);
  assert.equal(result.status, 0, result.stderr);
});

test("a changed model inside the packaged archive is rejected", () => {
  assert.ok(archive, "DESK_CHECK_ASAR must name the packaged archive");
  const changed = path.join(temp, "changed.asar");
  copyFileSync(archive, changed);
  const model = path.normalize("dist/renderer/models/face_landmarker.task");
  const offset = 8 + getRawHeader(changed).headerSize + Number(statFile(changed, model).offset);
  const fd = openSync(changed, "r+");
  try {
    const byte = Buffer.alloc(1);
    readSync(fd, byte, 0, 1, offset);
    byte[0] ^= 0xff;
    writeSync(fd, byte, 0, 1, offset);
  } finally {
    closeSync(fd);
  }
  const result = check(changed);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /face_landmarker\.task differs from the built file/);
});
