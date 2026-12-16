// Intent source: the captain chose a tray flyout on Windows. It must open beside the tray icon
// and stay wholly on screen wherever the taskbar is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { flyoutPosition, trayClickOpens } from "../src/core/flyout.ts";

const size = { width: 340, height: 260 };
// A 1920 x 1080 screen with a 48-point taskbar.
const screenBelowBar = { x: 0, y: 0, width: 1920, height: 1032 };

test("taskbar at the bottom: above the icon, clear of the taskbar", () => {
  assert.deepEqual(flyoutPosition({ x: 1700, y: 1040, width: 24, height: 32 }, size, screenBelowBar), { x: 1542, y: 760 });
});

test("an icon near the screen corner keeps the flyout on screen", () => {
  assert.deepEqual(flyoutPosition({ x: 1880, y: 1040, width: 24, height: 32 }, size, screenBelowBar), { x: 1568, y: 760 });
});

test("taskbar at the top: below it", () => {
  const workArea = { x: 0, y: 48, width: 1920, height: 1032 };
  assert.deepEqual(flyoutPosition({ x: 1700, y: 8, width: 24, height: 32 }, size, workArea), { x: 1542, y: 60 });
});

test("taskbar on the left: to its right, level with the icon", () => {
  const workArea = { x: 48, y: 0, width: 1872, height: 1080 };
  assert.deepEqual(flyoutPosition({ x: 8, y: 900, width: 32, height: 24 }, size, workArea), { x: 60, y: 782 });
});

test("no tray bounds: the bottom right corner of the screen", () => {
  assert.deepEqual(flyoutPosition({ x: 0, y: 0, width: 0, height: 0 }, size, screenBelowBar), { x: 1568, y: 760 });
});

// The tray icon toggles the flyout. On Windows the click first hides the flyout through its focus
// loss, so a click right after that hide is the person closing it, not asking to open it again.
test("a tray click right after the flyout lost focus closes it", () => {
  assert.equal(trayClickOpens(false, 10_000, 10_150), false);
});

test("a tray click on a flyout hidden a while ago opens it", () => {
  assert.equal(trayClickOpens(false, 10_000, 12_000), true);
});

test("a tray click on an open flyout closes it", () => {
  assert.equal(trayClickOpens(true, 0, 12_000), false);
});
