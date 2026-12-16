// Intent source: the cross-platform prototype spec asks for one file of test numbers that both the
// Swift maths and this TypeScript port must pass, so the two copies cannot drift apart. The Swift
// side is Tests/DeskCheckCoreTests/SharedMathsCasesTests.swift.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { advise, type Adjustment, type Advice } from "../src/core/advice.ts";
import { median, reading, type CameraModel, type EyePoints, type PostureReading, type Setup } from "../src/core/geometry.ts";

interface Cases {
  toleranceCm: number;
  readings: { name: string; eyes: EyePoints; camera: CameraModel; setup: Setup; expected: PostureReading | null }[];
  medians: { name: string; values: number[]; expected: number | null }[];
  advice: {
    name: string;
    reading: Pick<PostureReading, "distanceCm" | "eyeAboveScreenTopCm">;
    fixed: Adjustment[];
    expected: Advice[];
  }[];
}

const file = path.join(import.meta.dirname, "..", "..", "Tests", "shared", "maths-cases.json");
const cases = JSON.parse(readFileSync(file, "utf8")) as Cases;

test("every section of the shared file has cases", () => {
  assert.ok(cases.readings.length > 0 && cases.medians.length > 0 && cases.advice.length > 0);
});

describe("reading", () => {
  for (const c of cases.readings) {
    test(c.name, () => {
      const got = reading(c.eyes, c.camera, c.setup);
      if (c.expected === null) {
        assert.equal(got, null);
        return;
      }
      assert.ok(got);
      for (const key of ["distanceCm", "eyeAboveScreenTopCm", "eyeHeightAboveDeskCm"] as const) {
        assert.ok(
          Math.abs(got[key] - c.expected[key]) <= cases.toleranceCm,
          `${key}: got ${got[key]}, expected ${c.expected[key]}`,
        );
      }
    });
  }
});

describe("median", () => {
  for (const c of cases.medians) {
    test(c.name, () => assert.equal(median(c.values), c.expected));
  }
});

describe("advice", () => {
  for (const c of cases.advice) {
    test(c.name, () => assert.deepEqual(advise(c.reading, new Set(c.fixed)), c.expected));
  }
});
