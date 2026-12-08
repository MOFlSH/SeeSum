import assert from "node:assert/strict";
import test from "node:test";
import { abortRequest, isAbortError } from "./request-abort";

test("abortRequest uses the stable application cancellation reason", () => {
  const controller = new AbortController();

  abortRequest(controller);

  assert.equal(controller.signal.aborted, true);
  assert.equal(controller.signal.reason, "seesum-request-cancelled");
});

test("isAbortError recognizes the stable application cancellation reason", () => {
  const controller = new AbortController();
  abortRequest(controller);

  assert.equal(isAbortError(controller.signal.reason), true);
});
