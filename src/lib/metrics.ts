import { hasRenewalPlan, nextSubscriptionPayment } from "@/lib/subscription-state";
import { prisma } from "@/lib/prisma";
import type { DashboardInsightItem } from "@/lib/dashboard-insight-dismissal";
import { prismaStatisticsRepository } from "@/lib/statistics/repository";
import { getStatisticsReport } from "@/lib/statistics/service";
import type { DomainStatistics, SeriesPoint, StatisticsFilters, StatisticsScope } from "@/lib/statistics/types";

const DAY = 86400000;
const UPCOMING_WINDOW_DAYS = 30;

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function daysUntil(value: Date, today = startOfToday()) {
  const target = new Date(value);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / DAY);
}

function dateKey(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

type DashboardAsset = Awaited<ReturnType<typeof loadDashboardAssets>>[number];

async function loadDashboardAssets() {
  return prisma.asset.findMany({
    where: { deletedAt: null, isSubscription: false },
    select: {
      id: true,
      assetCode: true,
      name: true,
      status: true,
      price: true,
      purchaseDate: true,
      warrantyExpireDate: true,
      coverImage: true,
      soldDate: true,
      soldPrice: true,
      retiredDate: true,
      lostDate: true,
      isSubscription: true,
      billingCycle: true,
      nextRenewalDate: true,
      subStatus: true,
      createdAt: true,
      updatedAt: true,
      category: { select: { id: true, name: true, color: true } }
    }
  });
}

async function loadDashboardSubscriptions() {
  return prisma.asset.findMany({
    where: { deletedAt: null, isSubscription: true },
    select: {
      id: true,
      name: true,
      status: true,
      price: true,
      purchaseDate: true,
      isSubscription: true,
      billingCycle: true,
      nextRenewalDate: true,
      renewalMode: true,
      autoRenew: true,
      renewalPrice: true,
      subStatus: true,
      subscriptionBills: {
        where: { status: "upcoming" }, take: 1, orderBy: { billDate: "asc" },
        select: { amount: true, billDate: true, status: true }
      }
    }
  });
}

async function loadRecentAssets() {
  return prisma.asset.findMany({
    // 订阅只在订阅域呈现，不混入「最近新增资产」。
    where: { deletedAt: null, isSubscription: false },
    orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
    take: 6,
    select: {
      id: true,
      name: true,
      status: true,
      price: true,
      purchaseDate: true,
      coverImage: true,
      createdAt: true,
      category: { select: { id: true, name: true, color: true } }
    }
  });
}

async function loadHighValueAssets() {
  return prisma.asset.findMany({
    where: { deletedAt: null, isSubscription: false },
    orderBy: { price: "desc" },
    take: 5,
    select: {
      id: true,
      name: true,
      status: true,
      price: true,
      purchaseDate: true,
      coverImage: true,
      category: { select: { id: true, name: true, color: true } }
    }
  });
}

export async function getDashboard() {
  const repository = prismaStatisticsRepository;
  const now = new Date();
  const today = startOfToday();
  const toUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const yearFromUTC = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const earliestEvent = await repository.earliestEventDate();

  const yearFilters = (scope: StatisticsScope): StatisticsFilters => ({
    scope,
    preset: "year",
    from: yearFromUTC,
    to: toUTC,
    comparison: "none",
  });
  const allFilters = (scope: StatisticsScope): StatisticsFilters => {
    // 「全部」范围从最早事件日期（或较宽默认）到今天
    const from = earliestEvent ?? new Date(toUTC.getTime() - 10 * 365 * 86400000);
    return { scope, preset: "all", from, to: toUTC, comparison: "none" };
  };

  const [yearReport, allReport, monthSubscriptionReport, recentAssets, highValueAssets, dashboardAssets, dashboardSubscriptions] = await Promise.all([
    getStatisticsReport(yearFilters("overview"), { repository, now }),
    getStatisticsReport(allFilters("overview"), { repository, now }),
    getStatisticsReport(yearFilters("subscriptions"), { repository, now }),
    loadRecentAssets(),
    loadHighValueAssets(),
    loadDashboardAssets(),
    loadDashboardSubscriptions()
  ]);

  const overview = yearReport.overview!;
  const assets = overview.assets;
  const subscriptions = overview.subscriptions;
  const games = overview.games;

  const metricValue = (domain: DomainStatistics, key: string) => domain.metrics.find((m) => m.key === key)?.value ?? null;
  const statusCount = (status: string) => assets.distributions.find((d) => d.key === `status-${status}`)?.value ?? 0;

  const activeDailyCost = metricValue(assets, "active-daily-cost") ?? 0;
  const annualSubscription = metricValue(subscriptions, "annual-estimate") ?? 0;
  const monthSubscription = metricValue(subscriptions, "monthly-estimate") ?? 0;
  const actualPaidThisMonth = metricValue(monthSubscriptionReport.domain ?? subscriptions, "period-actual-paid") ?? 0;
  const renewalsSoonCount = metricValue(subscriptions, "renewals-soon-count") ?? 0;

  const metrics = {
    // 主指标：当前持有购入金额（只统计原始购买价）
    currentHeldPurchase: metricValue(assets, "current-held-purchase") ?? 0,
    // 辅助指标：当前持有总投入（纳入计入成本的附加项与维护费用）
    currentHeldTotal: metricValue(assets, "current-held-total") ?? 0,
    activeDailyCost,
    assetCount: metricValue(assets, "held-count") ?? 0,
    activeCount: statusCount("ACTIVE"),
    retiredCount: statusCount("RETIRED"),
    soldCount: statusCount("SOLD"),
    lostCount: statusCount("LOST"),
    annualSubscription,
    monthSubscription,
    actualPaidThisMonth,
    renewalsSoonCount,
    // 游戏库摘要（消费 Task 9 新指标键）
    gameTotalInvested: metricValue(games, "total-invested") ?? 0,
    gameCurrentCollectionCount: metricValue(games, "current-collection-count") ?? 0,
    gameCurrentInvested: metricValue(games, "current-invested") ?? 0,
    gameYearNetSpend: metricValue(games, "period-net-spend") ?? 0
  };

  // 分类分布：当前持有实物资产，按总投入（已解析真实分类名）
  const categoryDistribution = assets.distributions
    .filter((d) => d.key.startsWith("category-"))
    .map((d) => ({ name: d.name, value: d.value, count: d.count ?? 0 }));

  // 首页核心趋势：三域各取「今年 / 全部」两套，统一为 { name, value }
  const toTrend = (trends: Record<string, SeriesPoint[]> | undefined, key: string, field = "value") =>
    (trends?.[key] ?? []).map((point) => ({ name: point.label, value: point.values[field] ?? 0 }));
  const domainTrends = {
    assets: {
      thisYear: toTrend(overview.assets.trends, "new-invested"),
      all: toTrend(allReport.overview?.assets.trends, "new-invested")
    },
    subscriptions: {
      thisYear: toTrend(overview.subscriptions.trends, "actual-paid"),
      all: toTrend(allReport.overview?.subscriptions.trends, "actual-paid")
    },
    games: {
      thisYear: toTrend(overview.games.trends, "cash-flow", "net"),
      all: toTrend(allReport.overview?.games.trends, "cash-flow", "net")
    }
  };

  // 提醒编排（保留原有逻辑）
  const actionableSubscriptions = dashboardSubscriptions.filter(asset => hasRenewalPlan(asset, now)).map(asset => {
    const payment = nextSubscriptionPayment(asset, asset.subscriptionBills);
    return { ...asset, nextRenewalDate: payment.date ? new Date(payment.date) : null, renewalPrice: payment.amount };
  }).filter(asset => asset.nextRenewalDate);
  const upcomingRenewals = actionableSubscriptions
    .map((asset) => ({
      id: `renewal-${asset.id}`,
      assetId: asset.id,
      title: asset.name,
      type: "即将续费" as const,
      amount: asset.renewalPrice ?? undefined,
      date: dateKey(asset.nextRenewalDate!),
      daysRemaining: daysUntil(asset.nextRenewalDate!, today),
      href: `/assets/${asset.id}`
    }))
    .filter((item) => item.daysRemaining >= 0 && item.daysRemaining <= UPCOMING_WINDOW_DAYS)
    .sort((a, b) => a.date.localeCompare(b.date));
  const expiringWarranties = dashboardAssets
    .filter((asset) => asset.status === "ACTIVE" && asset.warrantyExpireDate)
    .map((asset) => ({
      id: `warranty-${asset.id}`,
      assetId: asset.id,
      title: asset.name,
      type: "保修到期" as const,
      date: dateKey(asset.warrantyExpireDate!),
      daysRemaining: daysUntil(asset.warrantyExpireDate!, today),
      href: `/assets/${asset.id}`
    }))
    .filter((item) => item.daysRemaining >= 0 && item.daysRemaining <= UPCOMING_WINDOW_DAYS)
    .sort((a, b) => a.date.localeCompare(b.date));
  const overdueRenewals = actionableSubscriptions
    .map((asset) => ({
      id: `overdue-renewal-${asset.id}`,
      assetId: asset.id,
      title: asset.name,
      type: "续费逾期" as const,
      amount: asset.renewalPrice ?? undefined,
      date: dateKey(asset.nextRenewalDate!),
      daysRemaining: daysUntil(asset.nextRenewalDate!, today),
      href: `/assets/${asset.id}`
    }))
    .filter((item) => item.daysRemaining < 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const overdueWarranties = dashboardAssets
    .filter((asset) => asset.status === "ACTIVE" && asset.warrantyExpireDate)
    .map((asset) => ({
      id: `overdue-warranty-${asset.id}`,
      assetId: asset.id,
      title: asset.name,
      type: "保修逾期" as const,
      date: dateKey(asset.warrantyExpireDate!),
      daysRemaining: daysUntil(asset.warrantyExpireDate!, today),
      href: `/assets/${asset.id}`
    }))
    .filter((item) => item.daysRemaining < 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const dashboardInsightItems: DashboardInsightItem[] = [
    ...upcomingRenewals,
    ...expiringWarranties,
    ...overdueRenewals,
    ...overdueWarranties
  ];

  return {
    metrics,
    categoryDistribution,
    highValueAssets,
    recentAssets,
    dashboardInsightItems,
    domainTrends
  };
}
