import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Intent: the install disclaimer and licence reach every place a person decides to install.
// The required wording, typed once: it must reach every place a person decides to install.
const disclaimer =
  'Desk Check is free, open-source software under the MIT licence, provided "as is", without warranty of any kind. It gives ergonomic suggestions, not medical advice. It runs entirely on your computer: it sends no data and stores no camera images. Use it at your own risk.';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

for (const path of ["desktop/README.md", "desktop/IT-SECURITY.md", "desktop/build/license.txt", ".github/workflows/desktop-release.yml"]) {
  test(`${path} carries the disclaimer word for word`, () => {
    assert.ok(read(path).includes(disclaimer));
  });
}

test("the installer's licence page carries the repository's MIT licence unchanged", () => {
  assert.ok(read("desktop/build/license.txt").trimEnd().endsWith(read("LICENSE").trim()));
});

test("the installer shows its licence page", () => {
  const { build } = JSON.parse(read("desktop/package.json"));
  assert.equal(build.nsis.oneClick, false, "a one-click installer skips the licence page");
  assert.equal(build.nsis.license, "build/license.txt");
});
