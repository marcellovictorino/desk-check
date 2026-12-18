// Intent: desktop release tags must match the package version and point to the win-linux branch.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const validator = fileURLToPath(new URL("../scripts/validate-release-tag.mjs", import.meta.url));
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const repo = mkdtempSync(path.join(os.tmpdir(), "desk-check-release-tag-"));
after(() => rmSync(repo, { recursive: true, force: true }));
git(repo, "init", "--quiet");
git(repo, "config", "commit.gpgsign", "false");
git(repo, "config", "core.hooksPath", path.join(repo, "no-hooks"));
git(repo, "config", "user.name", "Release test");
git(repo, "config", "user.email", "release-test@example.invalid");
writeFileSync(path.join(repo, "package.json"), '{"version":"0.1.0-rc.1"}\n');
git(repo, "add", "package.json");
git(repo, "commit", "--quiet", "-m", "Release candidate");
const desktop = git(repo, "rev-parse", "HEAD");
git(repo, "update-ref", "refs/remotes/origin/win-linux", desktop);
writeFileSync(path.join(repo, "package.json"), '{"version":"0.1.0"}\n');
git(repo, "commit", "--quiet", "-am", "Unmerged change");
const unmerged = git(repo, "rev-parse", "HEAD");
const check = (tag, commit) => spawnSync(process.execPath, [validator, tag, commit, "package.json"], { cwd: repo, encoding: "utf8" });

test("the release candidate on win-linux is accepted", () => {
  const result = check("desktop-v0.1.0-rc.1", desktop);
  assert.equal(result.status, 0, result.stderr);
});

test("a tag with a different version is rejected", () => {
  const result = check("desktop-v0.1.0", desktop);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Tag does not match package version/);
});

test("a commit not on win-linux is rejected even when its version matches", () => {
  const result = check("desktop-v0.1.0", unmerged);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /merge-base/);
});

test("a tag outside the desktop namespace is rejected", () => {
  const result = check("v0.1.0-rc.1", desktop);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Expected a desktop-v tag/);
});
