import assert from "node:assert/strict";
import test from "node:test";
import { abortRequest, isAbortError } from "./request-abort";

test("abortRequest uses the platform AbortError reason", () => {
  const controller = new AbortController();

  abortRequest(controller);

  assert.equal(controller.signal.aborted, true);
  assert.equal(controller.signal.reason?.name, "AbortError");
  assert.notEqual(controller.signal.reason, "seesum-request-cancelled");
});

test("isAbortError recognizes the default abort reason", () => {
  const controller = new AbortController();
  abortRequest(controller);

  assert.equal(isAbortError(controller.signal.reason), true);
});
