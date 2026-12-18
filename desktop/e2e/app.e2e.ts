// Intent sources: the prototype spec's Check desk with the bundled eye finder, its offline promise
// (every request outside the app's own files blocked, a strict content policy) and the captain's
// choice of a tray flyout on Windows with a window elsewhere.
//
// Runs the built app with Chromium's stand-in camera, a moving test picture with no face in it, so
// a check goes through the real camera code and the real eye finder and must answer No face found.
// Without DESK_CHECK_APP the test runs dist/ with Electron and covers everything. DESK_CHECK_APP names
// the fused packaged app: Playwright's own Electron launch needs the inspector fuse, which the release
// turns off, so that app is started with a debugging port and the page's journeys attach over it. The
// journeys that read the main process (window placement, the session's request block, closing the
// flyout) cannot attach that way and stay on the development app.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { _electron as electron, chromium, type Browser, type ElectronApplication, type Page } from "playwright";
import { cameraDidNotStart, noFace, starting } from "../src/core/outcome.ts";

const here = path.join(import.meta.dirname, "..");
const packaged = process.env.DESK_CHECK_APP;
const cameraArgs = ["--use-fake-device-for-media-stream", ...(process.env.DESK_CHECK_E2E_ARGS?.split(" ").filter(Boolean) ?? [])];

let app: ElectronApplication | undefined;
let page: Page;
let child: ChildProcess | undefined;
let browser: Browser | undefined;
let profile: string | undefined;

/** Starts the fused app with a debugging port and returns its first page. */
async function attachToPackagedApp(executable: string): Promise<Page> {
  profile = await mkdtemp(path.join(os.tmpdir(), "desk-check-fused-e2e-"));
  const args = ["--remote-debugging-port=0", ...cameraArgs, `--user-data-dir=${profile}`];
  if (process.platform === "linux") args.push("--no-sandbox");
  // Its own process group: an AppImage's launcher starts the app as a child, and killing the launcher
  // alone leaves that child holding the stderr pipe, so the test run would never end.
  const started = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe"], detached: process.platform !== "win32" });
  child = started;
  const endpoint = await new Promise<string>((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error(`No debugging endpoint: ${output}`)), 30_000);
    started.once("error", (error) => { clearTimeout(timer); reject(error); });
    started.once("exit", (code, signal) => { clearTimeout(timer); reject(new Error(`App exited ${code ?? signal}: ${output}`)); });
    started.stderr!.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(output);
      if (match) { clearTimeout(timer); resolve(match[1]!); }
    });
  });
  browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  assert.ok(context, "the packaged app exposes a browser context");
  return context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 30_000 }));
}

/** Skips a journey that needs the main process when the app under test is the fused one. */
function needsMainProcess(t: TestContext): ElectronApplication | undefined {
  if (!app) t.skip("reads the main process; runs on the development app");
  return app;
}

before(async () => {
  if (packaged) {
    page = await attachToPackagedApp(packaged);
    await page.waitForSelector("#check");
    return;
  }
  app = await electron.launch({ args: [here, ...cameraArgs], cwd: here });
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
  await browser?.close();
  if (child?.pid) {
    const exited = child.exitCode === null && child.signalCode === null ? new Promise((resolve) => child!.once("exit", resolve)) : undefined;
    try {
      if (process.platform === "win32") child.kill();
      else process.kill(-child.pid, "SIGKILL");
    } catch {
      // The whole group is already gone.
    }
    await exited;
  }
  child?.stderr?.destroy();
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test("the panel opens with Check desk and the camera off", async () => {
  assert.equal(await page.textContent("#status"), "The camera is off.");
  assert.equal(await page.isEnabled("#check"), true);
});

test("on Windows the panel is a flyout beside the tray, elsewhere a window", async (t) => {
  const main = needsMainProcess(t);
  if (!main) return;
  await page.waitForTimeout(500);
  const frame = await main.evaluate(({ BrowserWindow, screen }) => {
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

test("requests outside the app's files are cancelled for the whole session, not only by the page's policy", async (t) => {
  const main = needsMainProcess(t);
  if (!main) return;
  const result = await main.evaluate(async ({ session }) =>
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

// A withheld camera can leave the request unanswered, with no error: macOS does this to an app
// started by a program without camera rights, and Windows privacy settings can too. Like the Mac
// app, a check gives up eight seconds after asking for the camera. These run on the page's fake
// clock, so they stay last among the page's tests.
type Held = {
  asked: number;
  played: number;
  released: boolean;
  waiting: (() => void)[];
  late: MediaStreamTrack[];
  realGetUserMedia?: MediaDevices["getUserMedia"];
  release(): Promise<void>;
};

/** Camera requests wait until the test releases them, then get a real camera or one with no picture. */
async function holdCamera(answer: "real" | "no-picture"): Promise<void> {
  await page.evaluate((answer) => {
    const w = window as unknown as Held;
    w.realGetUserMedia ??= navigator.mediaDevices.getUserMedia;
    const real = w.realGetUserMedia.bind(navigator.mediaDevices);
    if (w.played === undefined) {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        w.played += 1;
        return play.call(this);
      };
    }
    Object.assign(w, { asked: 0, played: 0, released: false, waiting: [], late: [] });
    const open = async (constraints?: MediaStreamConstraints) => {
      const stream = answer === "real" ? await real(constraints) : document.createElement("canvas").captureStream(0);
      w.late.push(...stream.getTracks());
      return stream;
    };
    w.release = async () => {
      w.released = true;
      w.waiting.splice(0).forEach((go) => go());
    };
    navigator.mediaDevices.getUserMedia = (constraints) => {
      w.asked += 1;
      if (w.released) return open(constraints);
      return new Promise<void>((go) => w.waiting.push(go)).then(() => open(constraints));
    };
  }, answer);
}

async function giveCameraBack(): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as Held;
    if (w.realGetUserMedia) navigator.mediaDevices.getUserMedia = w.realGetUserMedia;
  });
}

let fakeClock = false;

/** Waits from Node's own clock: once the page's clock is fake, the page's waitForFunction never polls. */
async function until(what: string, holds: () => Promise<boolean>): Promise<void> {
  const end = Date.now() + 10_000;
  while (!(await holds())) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Presses Check desk; `midway` runs three seconds after the camera was asked for. */
async function checkUntilDeadline(midway?: () => Promise<void>): Promise<void> {
  if (!fakeClock) {
    // Paused, so the page's time moves only when the test moves it.
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1_000);
    fakeClock = true;
  }
  await page.click("#check");
  await until("the camera request", () => page.evaluate(() => (window as unknown as Held).asked > 0));
  await page.clock.runFor(3_000);
  await midway?.();
  await page.clock.runFor(4_900);
  assert.equal(await page.textContent("#status"), starting, "still starting just before eight seconds");
  await page.clock.runFor(200);
  await until("the camera-did-not-start status", async () => (await page.textContent("#status")) === cameraDidNotStart);
  assert.equal(await page.isEnabled("#check"), true);
}

test("a camera request with no answer ends the check at eight seconds, and a camera that opens later is closed", async () => {
  await holdCamera("real");
  try {
    await checkUntilDeadline();
    await page.evaluate(() => (window as unknown as Held).release());
    // The panel finishes opening the late camera before it can close it.
    await until("the late camera to close", () =>
      page.evaluate(() => {
        const late = (window as unknown as Held).late;
        return late.length > 0 && late.every((t) => t.readyState === "ended");
      }),
    );
  } finally {
    await giveCameraBack();
  }
});

test("a camera that opens three seconds in but sends no picture still ends eight seconds after the request", async () => {
  await holdCamera("no-picture");
  try {
    await checkUntilDeadline(async () => {
      await page.evaluate(() => (window as unknown as Held).release());
      await until("the panel to play the camera", () => page.evaluate(() => (window as unknown as Held).played > 0));
    });
    const states = await page.evaluate(() => (window as unknown as Held).late.map((t) => t.readyState));
    assert.ok(states.length > 0 && states.every((state) => state === "ended"), `camera tracks: ${states.join(", ")}`);
  } finally {
    await giveCameraBack();
  }
});

test("on Windows, closing the flyout (Alt+F4) keeps it for the tray icon", async (t) => {
  if (process.platform !== "win32") {
    t.skip("closing the window quits Desk Check where there is no tray");
    return;
  }
  const main = needsMainProcess(t);
  if (!main) return;
  const after = await main.evaluate(async ({ BrowserWindow }) => {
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
