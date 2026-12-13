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
import { cameraDidNotStart, noFace } from "../src/core/outcome.ts";
import { timeoutMs } from "../src/renderer/sampler.ts";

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
  assert.equal(await page.textContent("#status"), "The camera is off.");
  assert.equal(await page.isEnabled("#check"), true);
});

test("on Windows the panel is a flyout beside the tray, elsewhere a window", async () => {
  await page.waitForTimeout(500);
  const frame = await app.evaluate(({ BrowserWindow, screen }) => {
    const win = BrowserWindow.getAllWindows()[0]!;
    const work = screen.getDisplayMatching(win.getBounds()).workArea;
    return { platform: process.platform, visible: win.isVisible(), bounds: win.getBounds(), work };
  });
  assert.equal(frame.visible, true);
  if (frame.platform === "win32") {
    // Shown at start, wholly inside the screen above the taskbar, in its right half where the tray is.
    assert.ok(frame.bounds.x >= frame.work.x && frame.bounds.x + frame.bounds.width <= frame.work.x + frame.work.width);
    assert.ok(frame.bounds.y >= frame.work.y && frame.bounds.y + frame.bounds.height <= frame.work.y + frame.work.height);
    assert.ok(frame.bounds.x > frame.work.x + frame.work.width / 2);
  }
});

test("Check desk runs the camera and the bundled eye finder, then says no face was found", async () => {
  // Watches every status shown and every camera track handed out, and reads the panel's log line.
  const logs: string[] = [];
  page.on("console", (m) => logs.push(m.text()));
  await page.evaluate(() => {
    const w = window as unknown as { statuses: string[]; tracks: MediaStreamTrack[] };
    w.statuses = [];
    w.tracks = [];
    const status = document.querySelector("#status")!;
    // Each change replaces the status's text node. Read what each record added, not the status when
    // the callback runs: under load one callback can carry several changes. A record that only
    // removes text is a blank status, and is kept so the sequence check sees it.
    new MutationObserver((records) => {
      for (const record of records) {
        w.statuses.push(Array.from(record.addedNodes, (node) => node.textContent ?? "").join(""));
      }
    }).observe(status, { childList: true });
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      w.tracks.push(...stream.getTracks());
      return stream;
    };
  });
  await page.click("#check");
  assert.equal(await page.isEnabled("#check"), false);
  await page.waitForFunction((expected) => document.querySelector("#status")?.textContent === expected, noFace, {
    timeout: 60_000,
  });
  const seen = await page.evaluate(() => {
    const w = window as unknown as { statuses: string[]; tracks: MediaStreamTrack[] };
    return { statuses: w.statuses, tracks: w.tracks.map((t) => `${t.kind} ${t.readyState}`) };
  });
  // Starting, then the camera named once frames arrive, then the answer with the camera off.
  const shown = JSON.stringify(seen.statuses);
  assert.equal(seen.statuses.length, 3, shown);
  assert.equal(seen.statuses[0], "Starting the camera…", shown);
  assert.match(seen.statuses[1] ?? "", /^Camera on: .+\. Look at the screen…$/, shown);
  assert.equal(seen.statuses[2], noFace, shown);
  // The eye finder looked at frames and found no face, and the camera is really closed.
  const analysed = Number(logs.map((l) => /^check analysed=(\d+) samples=0$/.exec(l)?.[1]).find(Boolean) ?? 0);
  assert.ok(analysed > 0, `the eye finder looked at ${analysed} frames`);
  assert.deepEqual(new Set(seen.tracks), new Set(["video ended"]));
  assert.equal(await page.isEnabled("#check"), true);
  assert.equal(await page.locator("#result .tile").count(), 0);
});

test("a camera that never starts ends the check after the time limit, as on the Mac", async () => {
  // A withheld camera can leave the request unanswered, with no error: macOS does this for an app
  // started by a program without camera rights, and Windows privacy settings can too.
  await page.evaluate(() => {
    const w = window as unknown as { realGetUserMedia: MediaDevices["getUserMedia"] };
    w.realGetUserMedia = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = () => new Promise<MediaStream>(() => {});
  });
  try {
    const started = Date.now();
    await page.click("#check");
    await page.waitForFunction((expected) => document.querySelector("#status")?.textContent === expected, cameraDidNotStart, {
      timeout: 20_000,
    });
    assert.ok(Date.now() - started >= timeoutMs - 500, `gave up after ${Date.now() - started} ms`);
    assert.equal(await page.isEnabled("#check"), true);
  } finally {
    await page.evaluate(() => {
      const w = window as unknown as { realGetUserMedia: MediaDevices["getUserMedia"] };
      navigator.mediaDevices.getUserMedia = w.realGetUserMedia;
    });
  }
});

test("the panel's content policy stops requests to the internet", async () => {
  const outcome = await page.evaluate(async () => {
    const violations: string[] = [];
    document.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.effectiveDirective} ${e.blockedURI}`));
    const fetched = await fetch("https://example.com/data").then(
      () => "loaded",
      () => "blocked",
    );
    const image = await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => resolve("loaded");
      img.onerror = () => resolve("blocked");
      img.src = "https://example.com/picture.png";
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { fetched, image, violations };
  });
  assert.equal(outcome.fetched, "blocked");
  assert.equal(outcome.image, "blocked");
  assert.deepEqual(outcome.violations.sort(), ["connect-src https://example.com/data", "img-src https://example.com/picture.png"]);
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

test("the app sends its content policy with the page", async () => {
  const policy = await page.evaluate(async () => (await fetch(location.href)).headers.get("content-security-policy"));
  assert.ok(policy?.includes("default-src 'none'"));
});

test("on Windows, closing the flyout (Alt+F4) keeps it for the tray icon", async (t) => {
  if (process.platform !== "win32") {
    t.skip("closing the window quits Desk Check where there is no tray");
    return;
  }
  const after = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]!;
    win.show();
    // Runs after the app's own close handler, so it sees whether that handler kept the window.
    const cancelled = new Promise<boolean>((resolve) => win.once("close", (event) => resolve(event.defaultPrevented)));
    win.close();
    const kept = await cancelled;
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { kept, windows: BrowserWindow.getAllWindows().length, destroyed: win.isDestroyed(), visible: win.isVisible() };
  });
  assert.deepEqual(after, { kept: true, windows: 1, destroyed: false, visible: false });
});
