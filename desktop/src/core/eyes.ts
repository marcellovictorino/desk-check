import type { EyePoints } from "./geometry.ts";

/** One MediaPipe face landmark: x and y as fractions of the frame, origin top left. */
export interface Landmark {
  x: number;
  y: number;
}

/**
 * MediaPipe Face Landmarker's iris centres. Points 468 to 477 exist only in the model with irises;
 * 468 is the centre of the person's right iris and 473 the left.
 */
export const rightIrisCentre = 468;
export const leftIrisCentre = 473;

/**
 * The eye points the maths expects, from one face's landmarks: pixels with the origin at the
 * bottom left, as Apple Vision gives them to the Mac app. `pose` is the face's 4 x 4 transform,
 * column-major as MediaPipe gives it; its rotation about the vertical axis is the head turn.
 */
export function eyesFromLandmarks(
  landmarks: readonly Landmark[],
  width: number,
  height: number,
  pose?: readonly number[],
): EyePoints | null {
  const right = landmarks[rightIrisCentre];
  const left = landmarks[leftIrisCentre];
  if (!right || !left || !(width > 0) || !(height > 0)) return null;
  const toPixels = (p: Landmark) => ({ x: p.x * width, y: (1 - p.y) * height });
  return { left: toPixels(left), right: toPixels(right), imageWidth: width, imageHeight: height, yaw: yawOf(pose) };
}

/** Head turn in radians from a column-major 4 x 4 transform; 0 when there is none. */
export function yawOf(pose?: readonly number[]): number {
  if (!pose || pose.length < 16) return 0;
  // Row r, column c sits at c * 4 + r. For a rotation that turns first about the vertical axis,
  // row 0 column 2 is sin(yaw) cos(pitch) and row 2 column 2 is cos(yaw) cos(pitch).
  const yaw = Math.atan2(pose[8]!, pose[10]!);
  return Number.isFinite(yaw) ? yaw : 0;
}
