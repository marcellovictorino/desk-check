// Intent sources: the prototype spec's Check desk with the bundled eye finder, its offline promise
// (every request outside the app's own files blocked, a strict content policy) and the captain's
// choice of a tray flyout on Windows with a window elsewhere.
//
// Runs the built app with Chromium's stand-in camera, a moving test picture with no face in it, so
// a check goes through the real camera code and the real eye finder and must answer No face found.
// DESK_CHECK_APP names a packaged app to test; without it the test runs dist/ with Electron.
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { noFace } from "../src/core/outcome.ts";

const here = path.join(import.meta.dirname, "..");
const packaged = process.env.DESK_CHECK_APP;
const cameraArgs = ["--use-fake-device-for-media-stream", ...(process.env.DESK_CHECK_E2E_ARGS?.split(" ").filter(Boolean) ?? [])];

let app: ElectronApplication;
let page: Page;

before(async () => {
  app = await electron.launch(
    packaged ? { executablePath: packaged, args: cameraArgs } : { args: [here, ...cameraArgs], cwd: here },
  );
  page = await app.firstWindow();
  if (process.platform !== "win32") {
    // Keep the window off the screens of whoever runs the test; it still renders and runs as shown.
    await app.evaluate(({ app: electronApp, BrowserWindow }) => {
      electronApp.dock?.hide();
      for (const win of BrowserWindow.getAllWindows()) win.setOpacity(0);
    });
  }
  await page.waitForSelector("#check");
});

after(async () => {
  await app?.close();
});

test("the panel opens with Check desk and the camera off", async () => {
  assert.equal(await page.textContent("h1"), "Desk Check");
  assert.equal(await page.textContent("#status"), "The camera is off.");
  assert.equal(await page.isEnabled("#check"), true);
});

test("on Windows the panel is a flyout beside the tray, elsewhere a window", async () => {
  const frame = await app.evaluate(({ BrowserWindow, screen }) => {
    const win = BrowserWindow.getAllWindows()[0]!;
    const work = screen.getDisplayMatching(win.getBounds()).workArea;
    return { platform: process.platform, visible: win.isVisible(), bounds: win.getBounds(), work };
  });
  if (frame.platform === "win32") {
    // Shown at start, wholly inside the screen above the taskbar, in its right half where the tray is.
    assert.equal(frame.visible, true);
    assert.ok(frame.bounds.x >= frame.work.x && frame.bounds.x + frame.bounds.width <= frame.work.x + frame.work.width);
    assert.ok(frame.bounds.y >= frame.work.y && frame.bounds.y + frame.bounds.height <= frame.work.y + frame.work.height);
    assert.ok(frame.bounds.x > frame.work.x + frame.work.width / 2);
  } else {
    await page.waitForFunction(() => document.visibilityState === "visible");
  }
});

test("Check desk runs the camera and the bundled eye finder, then says no face was found", async () => {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { statuses: string[] }).statuses = seen;
    const status = document.querySelector("#status")!;
    new MutationObserver(() => seen.push(status.textContent ?? "")).observe(status, { childList: true, characterData: true, subtree: true });
  });
  await page.click("#check");
  assert.equal(await page.isEnabled("#check"), false);
  await page.waitForFunction((expected) => document.querySelector("#status")?.textContent === expected, noFace, {
    timeout: 60_000,
  });
  const statuses = await page.evaluate(() => (window as unknown as { statuses: string[] }).statuses);
  // Starting, then the camera named once frames arrive, then the answer with the camera off.
  assert.equal(statuses[0], "Starting the camera…");
  assert.match(statuses[1] ?? "", /^Camera on: .+\. Look at the screen…$/);
  assert.equal(statuses.at(-1), noFace);
  assert.equal(await page.isEnabled("#check"), true);
  assert.equal(await page.locator("#result .tile").count(), 0);
});

test("the panel cannot reach the internet", async () => {
  const outcome = await page.evaluate(async () => {
    const fetched = await fetch("https://example.com/").then(
      () => "loaded",
      () => "blocked",
    );
    const image = await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => resolve("loaded");
      img.onerror = () => resolve("blocked");
      img.src = "https://example.com/favicon.ico";
    });
    return { fetched, image };
  });
  assert.deepEqual(outcome, { fetched: "blocked", image: "blocked" });
});

test("requests outside the app's files are cancelled for the whole session, not only by the page's policy", async () => {
  const result = await app.evaluate(async ({ session }) =>
    session.defaultSession.fetch("https://example.com/").then(
      (r) => `loaded ${r.status}`,
      (e: Error) => e.message,
    ),
  );
  assert.match(result, /ERR_BLOCKED_BY_CLIENT/);
});

test("the page runs under a policy that allows only the app's own files", async () => {
  const policy = await page.evaluate(async () => (await fetch(location.href)).headers.get("content-security-policy"));
  assert.ok(policy);
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /connect-src 'self'/);
  assert.doesNotMatch(policy, /https?:/);
});
