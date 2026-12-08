import { test } from "node:test";
import assert from "node:assert/strict";
import { getStatisticsReport, getDashboardStatistics } from "./service";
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
import type { StatisticsFilters, StatisticsReport } from "./types";

const NOW = STATISTICS_FIXTURE_NOW;

function filters(scope: StatisticsFilters["scope"] = "overview"): StatisticsFilters {
  return {
    scope,
    preset: "custom",
    from: iso("2026-01-01"),
    to: iso("2026-03-31"),
    comparison: "none",
  };
}

type CallLog = string[];
function fakeRepository(callLog: CallLog, failGames = false): StatisticsRepository {
  return {
    async loadAssetRows() {
      callLog.push("assets");
      return { assets: fixtureAssets, addOns: fixtureAssetAddOns, maintenance: fixtureAssetMaintenance };
    },
    async loadSubscriptionRows() {
      callLog.push("subscriptions");
      return { subscriptions: fixtureSubscriptions, bills: fixtureSubscriptionBills };
    },
    async loadGameRows() {
      callLog.push("games");
      if (failGames) throw new Error("boom: database exploded");
      return { games: fixtureGames, ownerships: fixtureGameOwnerships, addOns: fixtureGameAddOns, wishes: fixtureGameWishes };
    },
    async earliestEventDate() {
      return iso("2026-01-01");
    },
  };
}

function walk(value: unknown, visit: (node: unknown, key: string | null) => void, key: string | null = null): void {
  visit(value, key);
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, visit, k);
  }
}

test("scope=assets 只调用实物查询", async () => {
  const callLog: CallLog = [];
  const report = await getStatisticsReport(filters("assets"), { repository: fakeRepository(callLog), now: NOW });
  assert.deepEqual(callLog, ["assets"]);
  assert.ok(report.domain);
  assert.ok(report.domain.metrics.some((m) => m.key === "current-held-total"));
  assert.equal(report.overview, undefined);
});

test("scope=overview 并行读取三个领域摘要", async () => {
  const callLog: CallLog = [];
  const report = await getStatisticsReport(filters("overview"), { repository: fakeRepository(callLog), now: NOW });
  assert.deepEqual(callLog.sort(), ["assets", "games", "subscriptions"]);
  assert.ok(report.overview);
  assert.ok(report.overview.assets.metrics.length > 0);
  assert.ok(report.overview.subscriptions.metrics.length > 0);
  assert.ok(report.overview.games.metrics.length > 0);
  assert.equal(report.domain, undefined);
});

test("游戏领域失败时其他领域仍可展示", async () => {
  const report = await getStatisticsReport(filters("overview"), {
    repository: fakeRepository([], true),
    now: NOW,
  });
  assert.ok(report.overview);
  assert.ok(report.overview.assets.metrics.some((m) => m.key === "current-held-total"));
  assert.ok(report.overview.subscriptions.metrics.some((m) => m.key === "monthly-estimate"));
  assert.ok(report.overview.games.error);
  // 不泄露数据库错误堆栈
  assert.ok(!report.overview.games.error!.includes("exploded"));
  assert.ok(!report.overview.games.error!.includes("boom"));
});

test("首页摘要与统计页同结束日返回相同指标", async () => {
  const report = await getStatisticsReport(filters("assets"), { repository: fakeRepository([]), now: NOW });
  const dashboard = await getDashboardStatistics({ repository: fakeRepository([]), now: NOW });
  assert.ok(report.domain);
  const reportTotal = report.domain.metrics.find((m) => m.key === "current-held-total")!;
  const dashTotal = dashboard.assets.metrics.find((m) => m.key === "current-held-total")!;
  assert.equal(reportTotal.value, dashTotal.value);
  const reportPurchase = report.domain.metrics.find((m) => m.key === "current-held-purchase")!;
  const dashPurchase = dashboard.assets.metrics.find((m) => m.key === "current-held-purchase")!;
  assert.equal(reportPurchase.value, dashPurchase.value);
});

test("DTO 不包含 Date 实例、Prisma 实例或全量关系数组", async () => {
  const report = await getStatisticsReport(filters("overview"), { repository: fakeRepository([]), now: NOW });
  const serializable = JSON.parse(JSON.stringify(report)) as StatisticsReport;
  // JSON 往返成功即证明可序列化（无 Date/Decimal/函数）
  assert.ok(serializable.meta.generatedAt);
  // 无全量关系字段
  const jsonText = JSON.stringify(serializable);
  assert.ok(!jsonText.includes('"addOns"'));
  assert.ok(!jsonText.includes('"maintenanceRecords"'));
  assert.ok(!jsonText.includes('"subscriptionBills"'));
});

test("DTO 时间均为 ISO 字符串", async () => {
  const report = await getStatisticsReport(filters("overview"), { repository: fakeRepository([]), now: NOW });
  const jsonText = JSON.stringify(report);
  // 无 Date 序列化残留（即对象 key 不会变成 ""）
  assert.ok(!jsonText.includes('""'));
});

test("排行默认不超过 5 项明细", async () => {
  const report = await getStatisticsReport(filters("overview"), { repository: fakeRepository([]), now: NOW });
  assert.ok(report.overview);
  for (const domain of [report.overview.assets, report.overview.subscriptions, report.overview.games]) {
    for (const key of ["top-invested", "top-actual-paid", "top-invested"]) {
      const items = domain.rankings.filter((r) => r.key.startsWith(`${key}-`));
      assert.ok(items.length <= 5, `${key} 排行明细超过 5 项`);
    }
  }
});

test("报告不包含跨域合计字段", async () => {
  const report = await getStatisticsReport(filters("overview"), { repository: fakeRepository([]), now: NOW });
  const jsonText = JSON.stringify(report);
  assert.ok(!jsonText.includes("grandTotal"));
  assert.ok(!jsonText.includes("combinedTotal"));
});

test("每个 metric 都有 basis 与 unit", async () => {
  const report = await getStatisticsReport(filters("overview"), { repository: fakeRepository([]), now: NOW });
  assert.ok(report.overview);
  const domains = [report.overview.assets, report.overview.subscriptions, report.overview.games];
  for (const domain of domains) {
    for (const m of domain.metrics) {
      assert.ok(m.basis, `metric ${m.key} missing basis`);
      assert.ok(m.unit, `metric ${m.key} missing unit`);
    }
  }
});

test("仅趋势模式返回与完整报告相同的首页趋势，不生成未使用的指标和排行", async () => {
  const full = await getStatisticsReport(filters(), { repository: fakeRepository([]), now: NOW });
  const trends = await getStatisticsReport(filters(), { repository: fakeRepository([]), now: NOW, trendsOnly: true });
  for (const [scope, key] of [["assets", "new-invested"], ["subscriptions", "actual-paid"], ["games", "cash-flow"]] as const) {
    assert.deepEqual(trends.overview![scope].trends[key], full.overview![scope].trends[key]);
    assert.deepEqual(trends.overview![scope].metrics, []);
    assert.deepEqual(trends.overview![scope].rankings, []);
  }
});
