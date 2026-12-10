import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { prepareIsolatedDatabase } from "./fixtures/isolated-db";

type StatisticsFilters = import("../src/lib/statistics/types").StatisticsFilters;

let database: ReturnType<typeof prepareIsolatedDatabase>;
let prisma: (typeof import("../src/lib/prisma"))["prisma"];
let repository: (typeof import("../src/lib/statistics/repository"))["prismaStatisticsRepository"];
let build: (typeof import("../src/lib/statistics/subscription-statistics"))["buildSubscriptionStatistics"];
let buildBuckets: (typeof import("../src/lib/statistics/range"))["buildBuckets"];
let softDelete: (typeof import("../src/lib/subscription-service"))["SubscriptionService"]["softDelete"];
let summaryRoute: typeof import("../src/app/api/subscriptions/summary/route");
let getDashboard: (typeof import("../src/lib/metrics"))["getDashboard"];

const NOW = new Date("2026-04-30T04:00:00.000Z");
const utc = (day: string) => new Date(`${day}T00:00:00.000Z`);

before(async () => {
  database = prepareIsolatedDatabase("subscription-deleted");
  ({ prisma } = await import("../src/lib/prisma"));
  ({ prismaStatisticsRepository: repository } = await import("../src/lib/statistics/repository"));
  ({ buildSubscriptionStatistics: build } = await import("../src/lib/statistics/subscription-statistics"));
  ({ buildBuckets } = await import("../src/lib/statistics/range"));
  ({ SubscriptionService: { softDelete } } = await import("../src/lib/subscription-service"));
  summaryRoute = await import("../src/app/api/subscriptions/summary/route");
  ({ getDashboard } = await import("../src/lib/metrics"));
});

after(async () => {
  await prisma?.$disconnect();
  database?.cleanup();
});

beforeEach(async () => {
  await prisma.subscriptionBill.deleteMany();
  await prisma.reminder.deleteMany();
  await prisma.asset.deleteMany();
  // 在用订阅：2026 年两笔已付账单，共 240
  await prisma.asset.create({
    data: {
      id: "sub-active", assetCode: "SS-ACTIVE", name: "在线设计工具", isSubscription: true,
      status: "ACTIVE", subStatus: "active", price: 120, billingCycle: "MONTHLY",
      purchaseDate: utc("2026-01-01"), nextRenewalDate: utc("2026-05-05"), serviceExpiresAt: utc("2026-05-05"),
      autoRenew: true, renewalMode: "auto", renewalPrice: 120, subscriptionSource: "official",
      paymentMethod: "微信支付",
      subscriptionBills: { create: [
        { billDate: utc("2026-02-05"), amount: 120, status: "paid" },
        { billDate: utc("2026-03-05"), amount: 120, status: "paid" }
      ] }
    }
  });
  // 已移入回收站的订阅：2019 年一笔 500 的历史付款
  await prisma.asset.create({
    data: {
      id: "sub-deleted", assetCode: "SS-DELETED", name: "旧版云盘", isSubscription: true,
      status: "RETIRED", subStatus: "cancelled", price: 500, billingCycle: "YEARLY",
      purchaseDate: utc("2019-05-20"), deletedAt: utc("2026-04-01"),
      subscriptionBills: { create: [{ billDate: utc("2019-06-01"), amount: 500, status: "paid" }] }
    }
  });
  // 无账单的在用订阅，用于确认活跃数量口径
  await prisma.asset.create({
    data: {
      id: "sub-quiet", assetCode: "SS-QUIET", name: "无账单服务", isSubscription: true,
      status: "ACTIVE", subStatus: "active", price: 10, billingCycle: "MONTHLY",
      purchaseDate: utc("2026-03-01"), nextRenewalDate: utc("2026-05-01"),
      autoRenew: false, renewalMode: "manual", subscriptionSource: "other"
    }
  });
});

function allFilters(): StatisticsFilters {
  return { scope: "subscriptions", preset: "all", from: utc("2018-01-01"), to: NOW, comparison: "none" };
}

async function reportFor(filters: StatisticsFilters) {
  const rows = await repository.loadSubscriptionRows();
  return build({ ...rows, filters, buckets: buildBuckets(filters), now: NOW });
}

function metric(stats: Awaited<ReturnType<typeof reportFor>>, key: string) {
  const found = stats.metrics.find((item) => item.key === key);
  assert.ok(found, `缺少指标 ${key}`);
  return found.value;
}

test("真实查询链路：软删除订阅的付款历史仍进入期间、本年、累计、趋势与排行", async () => {
  const stats = await reportFor(allFilters());

  assert.equal(metric(stats, "period-actual-paid"), 740);
  assert.equal(metric(stats, "all-actual-paid"), 740);
  assert.equal(metric(stats, "active-count"), 2);

  const trendTotal = (stats.trends["actual-paid"] ?? [])
    .reduce((sum, point) => sum + (point.values.value ?? 0), 0);
  assert.equal(trendTotal, 740);

  const deletedRanking = stats.rankings.find((item) => item.key === "top-actual-paid-sub-deleted");
  assert.ok(deletedRanking, "已删除订阅仍应出现在期间付款排行中");
  assert.equal(deletedRanking.value, 500);
  assert.match(deletedRanking.title, /已删除/);
  assert.equal(deletedRanking.href, "/trash");
});

test("软删除订阅不进入当前服务数量、当前费用折算与未来付款预算", async () => {
  const before = await reportFor(allFilters());
  const monthlyBefore = metric(before, "monthly-estimate") ?? 0;
  const soonBefore = metric(before, "renewals-soon-count") ?? 0;

  await softDelete("sub-active");

  const stats = await reportFor(allFilters());
  // 删除服务不等于退款
  assert.equal(metric(stats, "period-actual-paid"), 740);
  assert.equal(metric(stats, "all-actual-paid"), 740);
  // 本年付款同样不受删除影响
  assert.equal(metric(stats, "year-actual-paid"), metric(before, "year-actual-paid"));
  // 当前状态相关指标排除已删除订阅
  assert.equal(metric(stats, "active-count"), 1);
  assert.ok(monthlyBefore > (metric(stats, "monthly-estimate") ?? 0));
  assert.equal(metric(stats, "renewals-soon-count"), soonBefore - 1);
});

test("轻量汇总接口与完整报告口径一致，且包含已删除订阅的付款", async () => {
  const response = await summaryRoute.GET();
  const body = await response.json() as { metrics: Record<string, number> };
  const stats = await reportFor(allFilters());

  assert.equal(body.metrics["all-actual-paid"], metric(stats, "all-actual-paid"));
  assert.equal(body.metrics["all-actual-paid"], 740);
  assert.equal(body.metrics["monthly-estimate"], metric(stats, "monthly-estimate"));
});

test("首页聚合：删除订阅后本月付款不变，当前订阅估算下降", async () => {
  await prisma.subscriptionBill.create({
    data: { assetId: "sub-active", billDate: utc("2026-04-20"), amount: 77, status: "paid" }
  });

  const before = await getDashboard({ now: NOW });
  assert.equal(before.metrics.actualPaidThisMonth, 77);

  await softDelete("sub-active");

  const after = await getDashboard({ now: NOW });
  assert.equal(after.metrics.actualPaidThisMonth, 77);
  assert.ok((before.metrics.annualSubscription ?? 0) > (after.metrics.annualSubscription ?? 0));
});

test("「全部时间」的最早事件日期包含已删除订阅的早期付款", async () => {
  // 失败/待付账单不代表资金流，不应把「全部」范围拉得更早
  await prisma.subscriptionBill.create({
    data: { assetId: "sub-active", billDate: utc("2018-01-01"), amount: 99, status: "failed" }
  });
  const earliest = await repository.earliestEventDate();
  assert.ok(earliest);
  assert.equal(earliest.toISOString(), utc("2019-06-01").toISOString());

  // 以最早事件为起点时，区间付款不再遗漏任何历史付款
  const stats = await reportFor({ ...allFilters(), from: earliest });
  assert.equal(metric(stats, "period-actual-paid"), 740);
});
