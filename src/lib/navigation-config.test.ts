import assert from "node:assert/strict";
import test from "node:test";
import { navigationEntries, navigationGroups } from "./navigation-config";

test("navigation keeps the planned groups and order", () => {
  assert.deepEqual(navigationGroups.map((group) => group.label), ["总览", "我的记录", "事项", "管理"]);
  assert.deepEqual(navigationEntries.map((item) => item.href), [
    "/",
    "/insights",
    "/timeline",
    "/assets",
    "/subscriptions",
    "/games",
    "/reminders",
    "/locations",
    "/taxonomy",
    "/trash",
    "/settings"
  ]);
});

test("the asset entry uses the physical-asset name", () => {
  assert.equal(navigationEntries.find((item) => item.href === "/assets")?.label, "实物资产");
});
