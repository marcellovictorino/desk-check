// Intent: the hardened installer must still run a camera check with the bundled eye finder.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { noFace } from "../src/core/outcome.ts";

const executable = process.env.DESK_CHECK_APP;

test("the fused app opens and completes a check using the bundled model", { timeout: 90_000 }, async () => {
  assert.ok(executable, "DESK_CHECK_APP must name the packaged app");
  const profile = await mkdtemp(path.join(os.tmpdir(), "desk-check-fused-e2e-"));
  const args = ["--remote-debugging-port=0", "--use-fake-device-for-media-stream", `--user-data-dir=${profile}`];
  if (process.platform === "linux") args.push("--no-sandbox");
  const child = spawn(executable, args, {
    stdio: ["ignore", "ignore", "pipe"],
  });
  let browser;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let output = "";
      const timer = setTimeout(() => reject(new Error(`No debugging endpoint: ${output}`)), 30_000);
      child.once("error", (error) => { clearTimeout(timer); reject(error); });
      child.once("exit", (code, signal) => { clearTimeout(timer); reject(new Error(`App exited ${code ?? signal}: ${output}`)); });
      child.stderr.on("data", (chunk) => {
        output += chunk.toString();
        const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(output);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    browser = await chromium.connectOverCDP(endpoint);
    const context = browser.contexts()[0];
    assert.ok(context, "the packaged app exposes a browser context");
    const page = context.pages()[0] ?? await context.waitForEvent("page", { timeout: 30_000 });
    await page.waitForSelector("#check");
    const initial = await page.evaluate(() => ({ url: location.href, status: document.querySelector("#status")?.textContent, ready: document.readyState }));
    assert.equal(initial.status, "The camera is off.", JSON.stringify(initial));
    const logs = [];
    page.on("console", (message) => logs.push(message.text()));
    await page.evaluate(() => document.querySelector("#check").click());
    await page.waitForFunction((expected) => document.querySelector("#status")?.textContent === expected, noFace, { timeout: 60_000 });
    assert.ok(logs.some((line) => /^check analysed=[1-9]\d* samples=0$/.test(line)), "the bundled model analysed camera frames");
    assert.equal(await page.isEnabled("#check"), true);
  } finally {
    await browser?.close();
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill();
      await exited;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
