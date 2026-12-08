import assert from "node:assert/strict";
import test from "node:test";
import { buildAssetTimelineEvents, groupTimelineEvents, timelineAmountMetric, timelineUsageEndDate } from "../src/lib/timeline";

const baseAsset = {
  id: "asset-1",
  name: "iPad mini",
  status: "ACTIVE",
  price: 2999,
  purchaseDate: new Date("2026-01-02"),
  soldDate: null,
  soldPrice: null,
  retiredDate: null,
  lostDate: null
};

test("buildAssetTimelineEvents creates a purchase event when purchaseDate exists", () => {
  const events = buildAssetTimelineEvents([baseAsset]);

  assert.equal(events.length, 1);
  assert.equal(events[0].type, "purchase");
  assert.equal(events[0].dateKey, "2026-01-02");
});

test("buildAssetTimelineEvents creates sold event only for sold assets", () => {
  const events = buildAssetTimelineEvents([
    { ...baseAsset, status: "SOLD", soldDate: new Date("2026-03-04"), soldPrice: 1800 },
    { ...baseAsset, id: "asset-2", status: "ACTIVE", soldDate: new Date("2026-03-05") }
  ]);

  assert.deepEqual(events.map((event) => event.type), ["purchase", "sold", "purchase"]);
  assert.equal(events[1].dateKey, "2026-03-04");
});

test("buildAssetTimelineEvents puts terminal events without dates into undated bucket", () => {
  const events = buildAssetTimelineEvents([
    { ...baseAsset, status: "LOST", lostDate: null }
  ]);

  assert.equal(events[1].type, "lost");
  assert.equal(events[1].dateKey, null);
});

test("groupTimelineEvents groups same-day events and keeps undated events last in descending order", () => {
  const groups = groupTimelineEvents([
    { ...baseAsset, id: "asset-1", purchaseDate: new Date("2026-01-02") },
    { ...baseAsset, id: "asset-2", purchaseDate: new Date("2026-01-02") },
    { ...baseAsset, id: "asset-3", status: "RETIRED", purchaseDate: null, retiredDate: null }
  ], "desc");

  assert.equal(groups[0].dateKey, "2026-01-02");
  assert.equal(groups[0].events.length, 2);
  assert.equal(groups.at(-1)?.dateKey, null);
});

test("timelineUsageEndDate uses today for purchase events instead of purchase date", () => {
  const [event] = buildAssetTimelineEvents([baseAsset]);
  const today = new Date("2026-06-06");

  assert.equal(timelineUsageEndDate(event, today), today);
});

test("timelineAmountMetric uses sold price for sold events", () => {
  const [, soldEvent] = buildAssetTimelineEvents([
    { ...baseAsset, status: "SOLD", soldDate: new Date("2026-03-04"), soldPrice: 1800 }
  ]);

  assert.deepEqual(timelineAmountMetric(soldEvent), {
    label: "卖出价格",
    value: 1800
  });
});

test("timelineAmountMetric uses purchase price for non-sold events", () => {
  const [purchaseEvent] = buildAssetTimelineEvents([baseAsset]);

  assert.deepEqual(timelineAmountMetric(purchaseEvent), {
    label: "购买价格",
    value: 2999
  });
});

import { buildGameTimelineEvents } from "../src/lib/timeline";

test("buildGameTimelineEvents creates acquisition, add-on, and recovery events", () => {
  const events = buildGameTimelineEvents([
    {
      id: "game-1",
      title: "塞尔达",
      playStatus: "FINISHED",
      coverImage: null,
      ownerships: [
        {
          id: "own-1",
          platform: "Switch",
          paidAmountCny: 350,
          purchaseDate: new Date("2026-01-10"),
          soldAmountCny: null,
          soldDate: null,
          ownershipStatus: "ACTIVE"
        },
        {
          id: "own-2",
          platform: "Switch",
          paidAmountCny: 300,
          purchaseDate: new Date("2026-02-01"),
          soldAmountCny: 200,
          soldDate: new Date("2026-03-15"),
          ownershipStatus: "SOLD"
        }
      ],
      addOns: [
        { id: "addon-1", name: "DLC", paidAmountCny: 30, purchaseDate: new Date("2026-02-10") }
      ]
    }
  ]);

  const types = events.map((event) => event.type);
  assert.deepEqual(types, ["gameAcquired", "gameAcquired", "gameRecovered", "gameAddOnPurchased"]);
  assert.equal(events[0].amount, 350);
  assert.equal(events[2].amount, 200);
  assert.equal(events[2].dateKey, "2026-03-15");
});

test("wishlist creation and play-status changes create no timeline events", () => {
  // 输入只有持有版本与追加消费；愿望与游玩状态不进入事件构建
  const events = buildGameTimelineEvents([
    {
      id: "game-2",
      title: "仅愿望",
      playStatus: "BACKLOG",
      coverImage: null,
      ownerships: [],
      addOns: []
    }
  ]);
  assert.deepEqual(events, []);
});
