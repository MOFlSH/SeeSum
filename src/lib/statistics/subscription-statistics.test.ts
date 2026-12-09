import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSubscriptionStatistics } from "./subscription-statistics";
import { buildBuckets } from "./range";
import {
  STATISTICS_FIXTURE_NOW,
  fixtureSubscriptions,
  fixtureSubscriptionBills,
  iso,
} from "./test-fixtures";
import type { SubscriptionStatisticRow, SubscriptionBillStatisticRow } from "./test-fixtures";
import type { StatisticsFilters } from "./types";

const NOW = STATISTICS_FIXTURE_NOW;

function monthFilters(from: string, to: string): StatisticsFilters {
  return {
    scope: "subscriptions",
    preset: "custom",
    from: iso(from),
    to: iso(to),
    comparison: "none",
  };
}

function build(overrides?: {
  subscriptions?: SubscriptionStatisticRow[];
  bills?: SubscriptionBillStatisticRow[];
  filters?: StatisticsFilters;
}) {
  return buildSubscriptionStatistics({
    subscriptions: overrides?.subscriptions ?? fixtureSubscriptions,
    bills: overrides?.bills ?? fixtureSubscriptionBills,
    filters: overrides?.filters ?? monthFilters("2026-03-01", "2026-03-31"),
    buckets: buildBuckets(overrides?.filters ?? monthFilters("2026-03-01", "2026-03-31")),
    now: NOW,
  });
}

function metric(stats: ReturnType<typeof build>, key: string) {
  const found = stats.metrics.find((m) => m.key === key);
  assert.ok(found, `metric ${key} not found`);
  return found;
}

test("03 月实际支付只统计 paid 账单（failed 不计入）", () => {
  const stats = build();
  assert.equal(metric(stats, "period-actual-paid").value, 120); // 仅 S2
});

test("02 月实际支付包含已取消订阅的历史账单", () => {
  const stats = build({ filters: monthFilters("2026-02-01", "2026-02-28") });
  assert.equal(metric(stats, "period-actual-paid").value, 50); // S1 30 + S3 20
});

test("当前月度周期估算排除 cancelled 与 ONE_TIME", () => {
  const stats = build();
  assert.equal(metric(stats, "monthly-estimate").value, 50); // S1 30 + S2 10 + S5 10
});

test("当前年度周期估算", () => {
  const stats = build();
  assert.equal(metric(stats, "annual-estimate").value, 600); // S1 360 + S2 120 + S5 120
});

test("最近完整 paid 周期优先于资产配置价", () => {
  // S2 配置价 120，完整周期账单 120/365 天 → 年度估算 120（恰好一致）
  // 修改 S2 配置价为 999，估算应仍来自完整账单 120
  const subscriptions = fixtureSubscriptions.map((s) => (s.id === "sub-s2" ? { ...s, price: 999 } : s));
  const stats = build({ subscriptions });
  assert.equal(metric(stats, "annual-estimate").value, 600); // 360 + 120 + 120
});

test("ONE_TIME 单独计数，不进入周期估算", () => {
  const stats = build();
  const oneTime = metric(stats, "one-time-count");
  assert.equal(oneTime.value, 1);
  const invested = metric(stats, "one-time-invested");
  assert.equal(invested.value, 300);
  // 周期估算中无 S4
  assert.equal(metric(stats, "monthly-estimate").value, 50);
});

test("无账单订阅产生质量提示但仍展示估算", () => {
  const stats = build();
  const issue = stats.quality.find((q) => q.code === "no-paid-bill");
  assert.ok(issue);
  assert.equal(issue.count, 1); // S5
  assert.equal(issue.domain, "subscriptions");
});

test("活跃周期订阅数排除一次性与取消", () => {
  const stats = build();
  assert.equal(metric(stats, "active-count").value, 3); // S1 S2 S5
});

test("30 天内待续费排除过期、取消、终身、一次性", () => {
  const stats = build();
  // S1 nextRenewal 04-05 在未来 30 天内
  assert.equal(metric(stats, "renewals-soon-count").value, 1);
  assert.equal(metric(stats, "renewals-soon-amount").value, 0);
  assert.equal(metric(stats, "renewals-unknown-amount-count").value, 1);
});

test("分布项使用中文展示标签，同时保留原始筛选值", () => {
  const stats = build();
  const yearly = stats.distributions.find((d) => d.key === "cycle-YEARLY");
  assert.ok(yearly);
  assert.equal(yearly.name, "YEARLY");
  assert.equal(yearly.label, "每年");

  const official = stats.distributions.find((d) => d.key === "source-official");
  assert.ok(official);
  assert.equal(official.label, "官网自购");

  const missingSource = build({
    subscriptions: fixtureSubscriptions.map((s) => (s.id === "sub-s1" ? { ...s, subscriptionSource: null } : s)),
  }).distributions.find((d) => d.key === "source-unknown");
  assert.ok(missingSource);
  assert.equal(missingSource.label, "未填写");
});

test("paid 账单恰好位于边界计入，failed 在边界内不计入", () => {
  const stats = build({ filters: monthFilters("2026-02-05", "2026-02-05") });
  // 02-05 当天：S1 paid 30 计入；S1 03-05 failed 不在范围
  assert.equal(metric(stats, "period-actual-paid").value, 30);
});

test("多条 paid 周期选择 periodEnd 最新且完整的一条", () => {
  const bills: SubscriptionBillStatisticRow[] = [
    ...fixtureSubscriptionBills,
    // S2 追加一条更早的完整周期（金额 100），估算应仍取 120 那条
    { id: "bill-s2-00", assetId: "sub-s2", billDate: iso("2025-03-10"), amount: 100, periodStart: iso("2025-03-10"), periodEnd: iso("2026-03-10"), status: "paid" },
  ];
  const stats = build({ bills });
  // S2 取 120 那条：annual 120
  assert.equal(metric(stats, "annual-estimate").value, 600);
});

test("refunded 状态不进入 paid 支出", () => {
  const bills: SubscriptionBillStatisticRow[] = [
    ...fixtureSubscriptionBills,
    { id: "bill-s1-r", assetId: "sub-s1", billDate: iso("2026-03-20"), amount: 30, periodStart: null, periodEnd: null, status: "refunded" },
  ];
  const stats = build({ bills });
  assert.equal(metric(stats, "period-actual-paid").value, 120); // refunded 30 未计入
});

test("实际支付趋势按账单日期进入桶", () => {
  const stats = build();
  const trend = stats.trends["actual-paid"];
  assert.ok(trend && trend.length > 0);
  // 03 月趋势桶合计 = 120
  const total = trend.reduce((sum, p) => sum + (p.values["value"] ?? 0), 0);
  assert.equal(total, 120);
});

test("待续费恰好第 30 天计入", () => {
  const subscriptions = fixtureSubscriptions.map((s) =>
    s.id === "sub-s1" ? { ...s, nextRenewalDate: iso("2026-04-30") } : s,
  );
  const stats = build({ subscriptions });
  assert.equal(metric(stats, "renewals-soon-count").value, 1);
});

test("historical cash-flow filters keep current estimates explicitly dated today", () => {
  const historic = build({ filters: monthFilters("2024-01-01", "2024-12-31") });
  assert.equal(metric(historic, "period-actual-paid").value, 0);
  assert.equal(metric(historic, "monthly-estimate").label, "当前服务月均折算");
  assert.equal(metric(historic, "monthly-estimate").asOf, NOW.toISOString().slice(0, 10));
  assert.equal(metric(historic, "monthly-estimate").value, metric(build(), "monthly-estimate").value);
});

test("soft-deleted subscription payments remain in totals and the same ranking", () => {
  const subscriptions = fixtureSubscriptions.map(s => s.id === "sub-s2" ? { ...s, deletedAt: iso("2026-03-20") } : s);
  const stats = build({ subscriptions });
  assert.equal(metric(stats, "period-actual-paid").value, 120);
  const ranking = stats.rankings.find(r => r.key === "top-actual-paid-sub-s2");
  assert.equal(ranking?.value, 120);
  assert.match(ranking?.title ?? "", /已删除/);
  assert.equal(ranking?.href, "/trash");
  assert.equal(metric(stats, "active-count").value, 2);
});

test("paused subscriptions do not enter current estimates or renewal forecasts", () => {
  const subscriptions = fixtureSubscriptions.map(s => s.id === "sub-s1" ? { ...s, subStatus: "paused" } : s);
  const stats = build({ subscriptions });
  assert.equal(metric(stats, "monthly-estimate").value, 20);
  assert.equal(metric(stats, "renewals-soon-count").value, 0);
});

test("renewal budget uses a confirmed quote instead of historical purchase price", () => {
  const subscriptions = fixtureSubscriptions.map(s => s.id === "sub-s1" ? { ...s, renewalPrice: 49 } : s);
  const stats = build({ subscriptions });
  assert.equal(metric(stats, "renewals-soon-amount").value, 49);
  assert.equal(metric(stats, "renewals-unknown-amount-count").value, 0);
});

test("轻量订阅汇总的全部指标和质量提示与完整报告一致", () => {
  const filters = monthFilters("2026-03-01", "2026-03-31");
  const summary = buildSubscriptionStatistics({ subscriptions: fixtureSubscriptions, bills: fixtureSubscriptionBills,
    filters, buckets: buildBuckets(filters), now: NOW, summaryOnly: true });
  const report = build();
  assert.deepEqual(summary.metrics, report.metrics);
  assert.deepEqual(summary.quality, report.quality);
  assert.deepEqual(summary.trends, {});
  assert.deepEqual(summary.rankings, []);
  assert.deepEqual(summary.distributions, []);
});
