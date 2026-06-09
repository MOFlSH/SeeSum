export function abortRequest(controller: AbortController) {
  if (!controller.signal.aborted) {
    controller.abort("seesum-request-cancelled");
  }
}

export function isAbortError(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) return true;
  if (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError") return true;
  if (!error || typeof error !== "object") return false;

  const details = error as { name?: unknown; code?: unknown; message?: unknown };
  if (details.name === "AbortError" || details.code === "ABORT_ERR") return true;
  return details.message === "signal is aborted without reason";
}
