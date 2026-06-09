import assert from "node:assert/strict";
import test from "node:test";
import { abortRequest, isAbortError } from "../src/lib/request-abort";

test("isAbortError treats aborted signals as expected request cancellation", () => {
  const controller = new AbortController();
  controller.abort();

  assert.equal(isAbortError(new Error("signal is aborted without reason"), controller.signal), true);
});

test("isAbortError does not hide ordinary errors when the signal is still active", () => {
  const controller = new AbortController();

  assert.equal(isAbortError(new Error("database failed"), controller.signal), false);
});

test("abortRequest aborts with a non-DOMException reason for Next dev overlay", () => {
  const controller = new AbortController();

  abortRequest(controller);

  assert.equal(controller.signal.aborted, true);
  assert.equal(controller.signal.reason, "seesum-request-cancelled");
});
