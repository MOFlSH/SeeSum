import assert from "node:assert/strict";
import test from "node:test";
import { acknowledgeReminderRequests, summarizeReminderActions } from "./reminder-actions";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

test("acknowledgeReminderRequests keeps successful and failed records separate", async () => {
  const calls: string[] = [];
  const results = await acknowledgeReminderRequests(["ok", "bad", "offline"], async (input) => {
    const recordId = String(input).split("/").pop();
    calls.push(recordId ?? "");
    if (recordId === "ok") return jsonResponse(200, { status: "DONE" });
    if (recordId === "bad") return jsonResponse(409, { error: "提醒已经被处理" });
    throw new Error("network unavailable");
  });

  assert.deepEqual(calls.sort(), ["bad", "offline", "ok"]);
  assert.deepEqual(results.map((result) => [result.recordId, result.success]), [
    ["ok", true],
    ["bad", false],
    ["offline", false]
  ]);
  assert.equal(results[1].success ? "" : results[1].message, "提醒已经被处理");
  assert.equal(results[2].success ? "" : results[2].message, "网络异常，未能确认提醒状态，请重试。");
  assert.equal(summarizeReminderActions(1, 2), "已处理 1 条提醒，2 条失败。可仅重试失败项。");
});

test("summarizeReminderActions reports a clean batch", () => {
  assert.equal(summarizeReminderActions(3, 0), "已处理 3 条提醒。");
});
