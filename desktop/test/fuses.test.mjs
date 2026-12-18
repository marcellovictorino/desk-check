// Intent: a release must reject a packaged Electron binary with any requested fuse misconfigured.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, openSync, closeSync, readFileSync, readSync, rmSync, writeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { FuseV1Options, getCurrentFuseWire } from "@electron/fuses";
import { SENTINEL } from "@electron/fuses/dist/constants.js";

const source = process.env.DESK_CHECK_FUSE_FILE;
const root = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(path.join(os.tmpdir(), "desk-check-fuses-"));
after(() => rmSync(temp, { recursive: true, force: true }));
const check = (target) => spawnSync(process.execPath, ["scripts/check-fuses.mjs", target], { cwd: root, encoding: "utf8" });

test("all five requested fuses reject an incorrect setting", async () => {
  assert.ok(source, "DESK_CHECK_FUSE_FILE must name the packaged Electron binary");
  const copy = path.join(temp, "electron-binary");
  copyFileSync(source, copy);
  assert.equal(check(copy).status, 0, "the packaged binary must have the requested fuses");
  const wire = await getCurrentFuseWire(copy);
  const sentinel = Buffer.from(SENTINEL);
  const start = readFileSync(copy).indexOf(sentinel);
  assert.notEqual(start, -1, "the packaged binary contains an Electron fuse wire");
  const fd = openSync(copy, "r+");
  try {
    for (const name of ["RunAsNode", "EnableNodeOptionsEnvironmentVariable", "EnableNodeCliInspectArguments", "EnableEmbeddedAsarIntegrityValidation", "OnlyLoadAppFromAsar"]) {
      const index = FuseV1Options[name];
      const offset = start + sentinel.length + 2 + index;
      const original = Buffer.alloc(1);
      readSync(fd, original, 0, 1, offset);
      assert.equal(original[0], wire[index]);
      writeSync(fd, Buffer.from([original[0] === 48 ? 49 : 48]), 0, 1, offset);
      try {
        const result = check(copy);
        assert.notEqual(result.status, 0, `${name} must be checked`);
        assert.match(result.stderr, new RegExp(name));
      } finally {
        writeSync(fd, original, 0, 1, offset);
      }
    }
  } finally {
    closeSync(fd);
  }
});
