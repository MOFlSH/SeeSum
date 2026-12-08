import assert from "node:assert/strict";
import { test } from "node:test";
import { getDashboard } from "./metrics";
import type { StatisticsRepository } from "./statistics/repository";
import { fixtureAssets, fixtureAssetAddOns, fixtureAssetMaintenance, fixtureSubscriptions,
  fixtureSubscriptionBills, fixtureGames, fixtureGameOwnerships, fixtureGameAddOns,
  fixtureGameWishes, STATISTICS_FIXTURE_NOW, iso } from "./statistics/test-fixtures";

function repository(calls: string[], failAssets = false): StatisticsRepository {
  return {
    async loadAssetRows() {
      calls.push("assets");
      if (failAssets) throw new Error("database failure");
      return { assets: fixtureAssets, addOns: fixtureAssetAddOns, maintenance: fixtureAssetMaintenance };
    },
    async loadSubscriptionRows() { calls.push("subscriptions"); return { subscriptions: fixtureSubscriptions, bills: fixtureSubscriptionBills }; },
    async loadGameRows() { calls.push("games"); return { games: fixtureGames, ownerships: fixtureGameOwnerships, addOns: fixtureGameAddOns, wishes: fixtureGameWishes }; },
    async earliestEventDate() { calls.push("earliest"); return iso("2026-01-01"); },
  };
}

const loaders = {
  async loadRecentAssets() { return []; }, async loadHighValueAssets() { return []; },
  async loadDashboardAssets() { return []; }, async loadDashboardSubscriptions() { return []; },
  async loadDashboardReminders() { return []; },
};

test("真实首页入口：各领域只读取一次，本月付款不包含以前月份", async () => {
  const calls: string[] = [];
  const data = await getDashboard({ repository: repository(calls), now: STATISTICS_FIXTURE_NOW, loaders });
  assert.deepEqual(calls.sort(), ["assets", "earliest", "games", "subscriptions"]);
  assert.equal(data.metrics.actualPaidThisMonth, 120);
  assert.equal(data.metrics.currentHeldPurchase, 1900);
  assert.equal(data.metrics.currentHeldTotal, 2300);
  assert.deepEqual(data.errors, []);
});

test("首页统计失败保留其他领域，失败金额不会兜底为零，下一请求重新读取", async () => {
  const calls: string[] = [];
  const source = repository(calls, true);
  const data = await getDashboard({ repository: source, now: STATISTICS_FIXTURE_NOW, loaders });
  assert.equal(data.metrics.currentHeldPurchase, null);
  assert.equal(data.metrics.activeCount, null);
  assert.equal(data.metrics.actualPaidThisMonth, 120);
  assert.equal(data.errors.length, 1);
  await getDashboard({ repository: source, now: STATISTICS_FIXTURE_NOW, loaders });
  assert.equal(calls.filter(call => call === "assets").length, 2);
});
