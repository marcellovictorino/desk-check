// A port of Sources/DeskCheckCore/Geometry.swift. Keep the two in step: both run the cases in
// Tests/shared/maths-cases.json.

export interface Point {
  x: number;
  y: number;
}

/** The two eye positions in one camera frame, in pixels with the origin at the bottom left. */
export interface EyePoints {
  left: Point;
  right: Point;
  imageWidth: number;
  imageHeight: number;
  /** Head turn left or right in radians, when the face finder reports it. */
  yaw: number;
}

/** What the lens does to a person's position. */
export interface CameraModel {
  /** Focal length as a multiple of the image width: 0.5 / tan(horizontal field of view / 2). */
  focalWidths: number;
  /** Upward tilt of the lens in radians; 0 when the webcam looks straight at the person. */
  pitch: number;
}

/** Tape-measure inputs. Undefined means not measured, so the default estimate applies. */
export interface Setup {
  screenTopHeightCm?: number;
  lensOffsetCm?: number;
  /** True for a laptop's own camera and screen, which sit lower and nearer the desk than an external screen. */
  builtIn?: boolean;
}

export interface PostureReading {
  /** Eye to screen, along the camera's axis. */
  distanceCm: number;
  /** Positive when the eyes are above the top edge of the screen. */
  eyeAboveScreenTopCm: number;
  eyeHeightAboveDeskCm: number;
}

/** Typical distance between the pupils of an adult. */
export const defaultEyeSpanCm = 6.3;

/** No webcam reports its field of view, so an uncalibrated one assumes a typical 70 degrees. */
export const typicalFieldOfViewDegrees = 70;

export function cameraForFieldOfView(degrees: number): CameraModel {
  return { focalWidths: 0.5 / Math.tan((degrees * Math.PI) / 360), pitch: 0 };
}

function screenTop(setup: Setup): number {
  return setup.screenTopHeightCm ?? (setup.builtIn ? 24 : 45);
}

function lensOffset(setup: Setup): number {
  return setup.lensOffsetCm ?? (setup.builtIn ? 0.5 : 1);
}

/** Pixel distance between the eyes, corrected for a turned head. */
function spanPixels(eyes: EyePoints): number {
  const apparent = Math.hypot(eyes.right.x - eyes.left.x, eyes.right.y - eyes.left.y);
  return apparent / Math.max(Math.cos(Math.min(Math.abs(eyes.yaw), 1)), 0.5);
}

/** Pinhole model: the eyes' real span over their span in the frame is the distance over the focal length. */
export function reading(
  eyes: EyePoints,
  camera: CameraModel,
  setup: Setup,
  eyeSpanCm: number = defaultEyeSpanCm,
): PostureReading | null {
  const span = spanPixels(eyes);
  if (!(span > 1) || !(eyes.imageWidth > 0)) return null;
  const focalPx = camera.focalWidths * eyes.imageWidth;
  const distance = (focalPx * eyeSpanCm) / span;
  const midpointY = (eyes.left.y + eyes.right.y) / 2;
  const angle = Math.atan((midpointY - eyes.imageHeight / 2) / focalPx) + camera.pitch;
  const aboveTop = lensOffset(setup) + distance * Math.tan(angle);
  return {
    distanceCm: distance,
    eyeAboveScreenTopCm: aboveTop,
    eyeHeightAboveDeskCm: screenTop(setup) + aboveTop,
  };
}

/** The middle value of many, so one bad value cannot move the result. Null when there are none. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The middle reading of many frames, so one bad frame cannot move the result. */
export function medianReading(readings: readonly PostureReading[]): PostureReading | null {
  if (readings.length === 0) return null;
  return {
    distanceCm: median(readings.map((r) => r.distanceCm))!,
    eyeAboveScreenTopCm: median(readings.map((r) => r.eyeAboveScreenTopCm))!,
    eyeHeightAboveDeskCm: median(readings.map((r) => r.eyeHeightAboveDeskCm))!,
  };
}
