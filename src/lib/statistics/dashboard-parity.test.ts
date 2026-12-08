import { test } from "node:test";
import assert from "node:assert/strict";
import { getDashboardStatistics, getStatisticsReport } from "./service";
import type { StatisticsRepository } from "./repository";
import {
  STATISTICS_FIXTURE_NOW,
  fixtureAssets,
  fixtureAssetAddOns,
  fixtureAssetMaintenance,
  fixtureGames,
  fixtureGameAddOns,
  fixtureGameOwnerships,
  fixtureGameWishes,
  fixtureSubscriptionBills,
  fixtureSubscriptions,
  iso,
} from "./test-fixtures";
import type { DomainStatistics } from "./types";

const NOW = STATISTICS_FIXTURE_NOW;

function fakeRepository(): StatisticsRepository {
  return {
    async loadAssetRows() {
      return { assets: fixtureAssets, addOns: fixtureAssetAddOns, maintenance: fixtureAssetMaintenance };
    },
    async loadSubscriptionRows() {
      return { subscriptions: fixtureSubscriptions, bills: fixtureSubscriptionBills };
    },
    async loadGameRows() {
      return { games: fixtureGames, ownerships: fixtureGameOwnerships, addOns: fixtureGameAddOns, wishes: fixtureGameWishes };
    },
    async earliestEventDate() {
      return iso("2026-01-01");
    },
  };
}

function metric(domain: DomainStatistics, key: string) {
  const found = domain.metrics.find((m) => m.key === key);
  assert.ok(found, `metric ${key} not found`);
  return found;
}

test("首页与统计页实物当前持有购入金额一致", async () => {
  const repo = fakeRepository();
  const dashboard = await getDashboardStatistics({ repository: repo, now: NOW });
  const report = await getStatisticsReport(
    { scope: "assets", preset: "custom", from: iso("2026-01-01"), to: iso("2026-03-31"), comparison: "none" },
    { repository: repo, now: NOW },
  );
  const dashValue = metric(dashboard.assets, "current-held-purchase").value;
  const reportValue = metric(report.domain!, "current-held-purchase").value;
  assert.equal(dashValue, reportValue);
  assert.equal(dashValue, 1900);
});

test("首页与统计页实物当前持有总投入一致", async () => {
  const repo = fakeRepository();
  const dashboard = await getDashboardStatistics({ repository: repo, now: NOW });
  const report = await getStatisticsReport(
    { scope: "assets", preset: "custom", from: iso("2026-01-01"), to: iso("2026-03-31"), comparison: "none" },
    { repository: repo, now: NOW },
  );
  const dashValue = metric(dashboard.assets, "current-held-total").value;
  const reportValue = metric(report.domain!, "current-held-total").value;
  assert.equal(dashValue, reportValue);
  assert.equal(dashValue, 2300);
});

test("首页与统计页订阅月度/年度估算一致", async () => {
  const repo = fakeRepository();
  const dashboard = await getDashboardStatistics({ repository: repo, now: NOW });
  const report = await getStatisticsReport(
    { scope: "subscriptions", preset: "custom", from: iso("2026-01-01"), to: iso("2026-03-31"), comparison: "none" },
    { repository: repo, now: NOW },
  );
  assert.equal(
    metric(dashboard.subscriptions, "monthly-estimate").value,
    metric(report.domain!, "monthly-estimate").value,
  );
  assert.equal(
    metric(dashboard.subscriptions, "annual-estimate").value,
    metric(report.domain!, "annual-estimate").value,
  );
  assert.equal(metric(dashboard.subscriptions, "monthly-estimate").value, 50);
  assert.equal(metric(dashboard.subscriptions, "annual-estimate").value, 600);
});

test("首页与统计页游戏累计投入与当前持有投入一致", async () => {
  const repo = fakeRepository();
  const dashboard = await getDashboardStatistics({ repository: repo, now: NOW });
  const report = await getStatisticsReport(
    { scope: "games", preset: "custom", from: iso("2026-01-01"), to: iso("2026-03-31"), comparison: "none" },
    { repository: repo, now: NOW },
  );
  assert.equal(
    metric(dashboard.games, "total-invested").value,
    metric(report.domain!, "total-invested").value,
  );
  assert.equal(
    metric(dashboard.games, "current-invested").value,
    metric(report.domain!, "current-invested").value,
  );
  assert.equal(metric(dashboard.games, "total-invested").value, 928);
  assert.equal(metric(dashboard.games, "current-invested").value, 628);
});

test("首页摘要按业务域分域展示，无跨域合计字段", async () => {
  const repo = fakeRepository();
  const dashboard = await getDashboardStatistics({ repository: repo, now: NOW });
  const json = JSON.stringify(dashboard);
  assert.ok(!json.includes("grandTotal"));
  assert.ok(!json.includes("combinedTotal"));
  assert.ok(!json.includes('"addOns"'));
});
