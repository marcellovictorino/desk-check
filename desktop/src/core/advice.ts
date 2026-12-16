// A port of Sources/DeskCheckCore/Advice.swift. Keep the two in step: both run the cases in
// Tests/shared/maths-cases.json.
import type { PostureReading } from "./geometry.ts";

export type AdviceStatus = "good" | "adjust" | "fixed";

export interface Advice {
  status: AdviceStatus;
  sentence: string;
}

/** The names the settings file uses for what a setup can or cannot move. */
export type Adjustment = "screen_height" | "screen_distance" | "desk_height" | "chair_height";

/** Comfortable eye-to-screen distance in cm, and the distance advice aims for when outside it. */
export const distanceBand = { lower: 50, upper: 70 } as const;
export const distanceTarget = 60;
/** Comfortable height of the eyes above the top edge of the screen in cm, and the aim when outside it. */
export const heightBand = { lower: 0, upper: 10 } as const;
export const heightTarget = 5;

/** Swift's rounded() rounds halves away from zero; Math.round rounds them up, so -6.5 would give -6, not -7. */
function roundedInt(v: number): number {
  const r = Math.sign(v) * Math.round(Math.abs(v));
  return r === 0 ? 0 : r;
}

function cm(v: number): string {
  return `${roundedInt(v)} cm`;
}

function relative(v: number): string {
  const r = roundedInt(v);
  return r >= 0 ? `${r} cm above its top edge` : `${-r} cm below its top edge`;
}

function screenDistance(d: number): Advice {
  if (d >= distanceBand.lower && d <= distanceBand.upper) {
    return { status: "good", sentence: `Distance: right at ${cm(d)}.` };
  }
  const move = Math.abs(distanceTarget - d);
  const direction = d < distanceBand.lower ? "further away" : "closer";
  return { status: "adjust", sentence: `Distance: move the screen ${cm(move)} ${direction}.` };
}

function screenHeight(eyeAboveTop: number): Advice {
  if (eyeAboveTop >= heightBand.lower && eyeAboveTop <= heightBand.upper) {
    return { status: "good", sentence: `Screen: height is right, eyes ${relative(eyeAboveTop)}.` };
  }
  const move = Math.abs(heightTarget - eyeAboveTop);
  const verb = eyeAboveTop < heightBand.lower ? "lower" : "raise";
  return { status: "adjust", sentence: `Screen: ${verb} ${cm(move)}.` };
}

/** One sentence per adjustment, each with a number. A fixed adjustment is reported but not advised. */
export function advise(
  r: Pick<PostureReading, "distanceCm" | "eyeAboveScreenTopCm">,
  fixed: ReadonlySet<Adjustment> = new Set(),
): Advice[] {
  const distance = fixed.has("screen_distance")
    ? {
        status: "fixed" as const,
        sentence: `Screen distance is fixed in this setup; it is ${cm(r.distanceCm)} from your eyes.`,
      }
    : screenDistance(r.distanceCm);
  const height = fixed.has("screen_height")
    ? {
        status: "fixed" as const,
        sentence: `Screen height is fixed in this setup; your eyes are ${relative(r.eyeAboveScreenTopCm)}.`,
      }
    : screenHeight(r.eyeAboveScreenTopCm);
  return [distance, height];
}
