import { advise, type Advice } from "../core/advice.ts";
import { cameraForFieldOfView, medianReading, reading, typicalFieldOfViewDegrees, type Setup } from "../core/geometry.ts";
import * as text from "../core/outcome.ts";
import { CameraError, sample } from "./sampler.ts";

declare global {
  interface Window {
    deskCheck?: { fitHeight(height: number): void; quit(): void };
  }
}

const params = new URLSearchParams(location.search);
const platform = params.get("platform") ?? "";
// No settings file yet: every webcam is uncalibrated and the screen is an external one with the
// default heights, as on a fresh Mac setup.
const camera = cameraForFieldOfView(typicalFieldOfViewDegrees);
const setup: Setup = {};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const result = $<HTMLElement>("result");
const note = $<HTMLParagraphElement>("note");
const status = $<HTMLParagraphElement>("status");
const checkButton = $<HTMLButtonElement>("check");
const panel = $<HTMLElement>("panel");

const icons: Record<Advice["status"] | "checking", string> = {
  good: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.8 8.2l2.1 2.1 4.3-4.6" fill="none" stroke="#1e1e1e" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  adjust:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M8 3.6v8.8M5.8 5.6 8 3.4l2.2 2.2M5.8 10.4 8 12.6l2.2-2.2" fill="none" stroke="#1e1e1e" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  fixed:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><rect x="5.3" y="7.3" width="5.4" height="4" rx="0.8" fill="#1e1e1e"/><path d="M6.4 7.3V6.2a1.6 1.6 0 0 1 3.2 0v1.1" fill="none" stroke="#1e1e1e" stroke-width="1.3"/></svg>',
  checking: '<span class="spinner" aria-hidden="true"></span>',
};

function tile(kind: keyof typeof icons, sentence: string): HTMLElement {
  const row = document.createElement("div");
  row.className = `tile ${kind === "checking" ? "" : kind}`;
  row.innerHTML = icons[kind];
  const words = document.createElement("span");
  words.textContent = sentence;
  row.append(words);
  return row;
}

function fit(): void {
  // The panel's own height: the page's scroll height never falls below the window's.
  window.deskCheck?.fitHeight(panel.getBoundingClientRect().height);
}

function show(message: string): void {
  status.textContent = message;
  fit();
}

function clearResult(): void {
  result.replaceChildren();
  note.hidden = true;
}

async function check(): Promise<void> {
  checkButton.disabled = true;
  clearResult();
  result.append(tile("checking", text.checking));
  show(text.starting);
  try {
    const run = await sample((name) => show(text.cameraOn(name)));
    clearResult();
    const readings = run.samples.map((eyes) => reading(eyes, camera, setup)).filter((r) => r !== null);
    const median = medianReading(readings);
    // Like the Mac app's log, so a run can be read back without looking at the panel.
    console.info(`check analysed=${run.analysed} samples=${readings.length}`);
    if (!median) {
      show(text.noFace);
      return;
    }
    const advice = advise(median);
    for (const item of advice) result.append(tile(item.status, item.sentence));
    const summary = document.createElement("p");
    summary.className = "caption";
    summary.textContent = text.summary(median.distanceCm, median.eyeHeightAboveDeskCm);
    result.append(summary);
    note.textContent = text.notCalibratedNote;
    note.hidden = false;
    // The same line the Mac app writes to its log, so the two can be compared for one sitting.
    console.info(
      `check distance=${median.distanceCm.toFixed(1)} ` +
        `eyeAboveTop=${median.eyeAboveScreenTopCm.toFixed(1)} eyeHeight=${median.eyeHeightAboveDeskCm.toFixed(1)}`,
    );
    show(text.checked(advice.every((a) => a.status !== "adjust"), run.cameraName));
  } catch (e) {
    clearResult();
    if (e instanceof CameraError) {
      show(
        e.kind === "permission"
          ? text.noPermission(platform)
          : e.kind === "no-camera"
            ? text.noCamera
            : e.kind === "stalled"
              ? text.cameraDidNotStart
              : text.cameraFailed(e.message),
      );
    } else {
      show(text.finderFailed(e instanceof Error ? e.message : String(e)));
    }
  } finally {
    checkButton.disabled = false;
    checkButton.focus();
  }
}

checkButton.addEventListener("click", () => void check());
$<HTMLButtonElement>("quit").addEventListener("click", () => window.deskCheck?.quit());
$<HTMLParagraphElement>("version").textContent = `Version ${params.get("version") ?? ""} prototype`;
checkButton.focus();
new ResizeObserver(fit).observe(panel);
fit();
