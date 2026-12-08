import assert from "node:assert/strict";
import test from "node:test";
import { parseSidebarCollapsed } from "./navigation-preferences";

test("sidebar preference only accepts the explicit persisted value", () => {
  assert.equal(parseSidebarCollapsed("true"), true);
  assert.equal(parseSidebarCollapsed("false"), false);
  assert.equal(parseSidebarCollapsed(null), false);
  assert.equal(parseSidebarCollapsed("1"), false);
});
