// Intent: a check gives up eight seconds after asking for the camera, as the Mac app does, even when
// the camera is withheld without an error. Closing a camera that opens late is checked end to end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { beforeDeadline, DeadlinePassed } from "../src/core/deadline.ts";

test("work that never settles ends at the deadline", { timeout: 2000 }, async () => {
  await assert.rejects(beforeDeadline(new Promise<never>(() => {}), Date.now() + 10), DeadlinePassed);
});
