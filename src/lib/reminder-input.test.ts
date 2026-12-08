import assert from "node:assert/strict";
import test from "node:test";
import { parseReminderDate, reminderCreateSchema, reminderUpdateSchema } from "./reminder-input";

test("parseReminderDate accepts real calendar dates and rejects rolled dates", () => {
  assert.equal(parseReminderDate("2026-02-28")?.toISOString(), "2026-02-28T00:00:00.000Z");
  assert.equal(parseReminderDate("2026-02-30"), null);
  assert.equal(parseReminderDate("2026/02/28"), null);
});

test("reminder input schemas normalize optional asset links", () => {
  assert.deepEqual(reminderCreateSchema.parse({ title: "  清洁镜头  ", date: "2026-06-15", assetId: "  asset-1 " }), {
    title: "清洁镜头",
    date: "2026-06-15",
    assetId: "asset-1"
  });
  assert.equal(reminderCreateSchema.parse({ title: "独立提醒", date: "2026-06-15", assetId: "" }).assetId, null);
  assert.equal(reminderUpdateSchema.parse({ status: "DONE" }).status, "DONE");
});
