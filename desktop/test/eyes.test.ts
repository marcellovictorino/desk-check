// Intent source: the prototype spec feeds MediaPipe's iris centres and head turn into the same
// maths as the Mac app, whose eye points come from Apple Vision in pixels with the origin at the
// bottom left. These tests pin that conversion; the shared maths cases cover what follows it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { eyesFromLandmarks, yawOf, type Landmark } from "../src/core/eyes.ts";

/** A full 478-point face with only the two iris centres placed; the others are never read. */
function face(right: Landmark, left: Landmark): Landmark[] {
  const points: Landmark[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  points[468] = right;
  points[473] = left;
  return points;
}

test("iris centres become pixels with the origin at the bottom left", () => {
  // The person's right iris shows on the image's left. 0.25 of 1080 from the top is 810 from the bottom.
  const eyes = eyesFromLandmarks(face({ x: 0.46875, y: 0.25 }, { x: 0.53125, y: 0.25 }), 1920, 1080);
  assert.ok(eyes);
  assert.equal(eyes.right.x, 900);
  assert.equal(eyes.left.x, 1020);
  assert.equal(eyes.right.y, 810);
  assert.equal(eyes.left.y, 810);
  assert.equal(eyes.imageWidth, 1920);
  assert.equal(eyes.imageHeight, 1080);
});

test("a face model without iris points gives no eyes", () => {
  assert.equal(eyesFromLandmarks(face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }).slice(0, 468), 1920, 1080), null);
});

/** A column-major transform: a turn of `yaw` about the vertical axis, then a nod of `pitch`. */
function pose(yaw: number, pitch: number): number[] {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  // Ry(yaw) times Rx(pitch), written row by row, then stored column by column.
  const rows = [
    [cy, sy * sp, sy * cp, 0],
    [0, cp, -sp, 0],
    [-sy, cy * sp, cy * cp, -40],
    [0, 0, 0, 1],
  ];
  return [0, 1, 2, 3].flatMap((c) => rows.map((row) => row[c]!));
}

test("the head turn is read from the face transform, whatever the nod", () => {
  assert.ok(Math.abs(yawOf(pose(0.4, 0)) - 0.4) < 1e-12);
  assert.ok(Math.abs(yawOf(pose(-0.3, 0.25)) + 0.3) < 1e-12);
});

test("no transform means no head turn", () => {
  assert.equal(yawOf(undefined), 0);
});
