// Intent: a check gives up eight seconds after asking for the camera, as the Mac app does, even when
// the camera is withheld without an error; a camera that opens after that is closed, not left on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { beforeDeadline, DeadlinePassed } from "../src/core/deadline.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

test("work that never settles ends at the deadline", { timeout: 2000 }, async () => {
  await assert.rejects(beforeDeadline(new Promise<never>(() => {}), Date.now() + 10), DeadlinePassed);
});

test("work that settles in time keeps its value", async () => {
  assert.equal(await beforeDeadline(Promise.resolve("camera"), Date.now() + 1000), "camera");
});

test("work that succeeds after the deadline is handed back to be released", { timeout: 2000 }, async () => {
  const camera = deferred<string>();
  const released: string[] = [];
  await assert.rejects(beforeDeadline(camera.promise, Date.now() + 10, (v) => released.push(v)), DeadlinePassed);
  camera.resolve("stream");
  await camera.promise;
  await Promise.resolve();
  assert.deepEqual(released, ["stream"]);
});
