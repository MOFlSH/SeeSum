export function abortRequest(controller: AbortController) {
  if (!controller.signal.aborted) {
    // Next.js dev overlay reports the platform DOMException produced by a
    // default abort as an unhandled console error even when fetch is caught.
    // A stable application reason keeps expected request cancellation quiet.
    controller.abort("seesum-request-cancelled");
  }
}

export function isAbortError(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) return true;
  if (error === "seesum-request-cancelled") return true;
  if (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError") return true;
  if (!error || typeof error !== "object") return false;

  const details = error as { name?: unknown; code?: unknown; message?: unknown };
  if (details.name === "AbortError" || details.code === "ABORT_ERR") return true;
  return details.message === "signal is aborted without reason";
}
