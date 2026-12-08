import assert from "node:assert/strict";
import test from "node:test";
import { subscriptionTabFromHash, subscriptionTabHash } from "@/lib/detail-tabs";

test("subscription detail tabs restore known hashes and default unknown hashes", () => {
  assert.equal(subscriptionTabFromHash("#bills"), "bills");
  assert.equal(subscriptionTabFromHash("docs"), "docs");
  assert.equal(subscriptionTabFromHash("#unknown"), "overview");
  assert.equal(subscriptionTabFromHash(null), "overview");
});

test("subscription detail tabs expose stable hashes for deep links", () => {
  assert.equal(subscriptionTabHash("overview"), "#overview");
  assert.equal(subscriptionTabHash("docs"), "#docs");
});
