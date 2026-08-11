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

type StatusCountRow = { status: string; count: number };
type CategoryDistributionRow = { categoryId: string | null; value: number; count: number };
type CategoryNameRow = { id: string; name: string };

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
      subStatus: true,
      subscriptionBills: {
        where: { status: "paid", periodStart: { not: null }, periodEnd: { not: null } },
        select: { amount: true, status: true, periodStart: true, periodEnd: true },
        orderBy: { periodEnd: "desc" }
      }
    }
  });
}

async function loadTrendAssets() {
  return prisma.asset.findMany({
    where: { deletedAt: null },
    select: { price: true, purchaseDate: true }
  });
}

async function loadRecentAssets() {
  return prisma.asset.findMany({
    where: { deletedAt: null },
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

function cumulativeValueAtMonthEnds(assets: Pick<DashboardAsset, "purchaseDate" | "price">[], monthEnds: Date[], formatName: (date: Date, index: number) => string) {
  const sorted = assets
    .filter((asset) => asset.purchaseDate)
    .sort((a, b) => a.purchaseDate!.getTime() - b.purchaseDate!.getTime());
  let running = 0;
  let assetIndex = 0;

  return monthEnds.map((date, index) => {
    while (assetIndex < sorted.length && sorted[assetIndex].purchaseDate!.getTime() <= date.getTime()) {
      running += sorted[assetIndex].price;
      assetIndex++;
    }
    return { name: formatName(date, index), value: running };
  });
}

function allTrendMonthEnds(assets: Pick<DashboardAsset, "purchaseDate">[]) {
  const purchaseDates = assets.map((asset) => asset.purchaseDate).filter((date): date is Date => !!date);
  const maxDate = new Date();
  let minDate = new Date(maxDate);
  if (purchaseDates.length > 0) {
    minDate = new Date(Math.min(...purchaseDates.map((date) => date.getTime())));
  } else {
    minDate.setMonth(minDate.getMonth() - 11);
  }

  const totalMonths = (maxDate.getFullYear() - minDate.getFullYear()) * 12 + (maxDate.getMonth() - minDate.getMonth());
  let step = 1;
  if (totalMonths > 60) {
    step = 6;
  } else if (totalMonths > 36) {
    step = 3;
  } else if (totalMonths > 18) {
    step = 2;
  }

  const monthEnds: Date[] = [];
  const temp = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
  while (temp < maxDate) {
    monthEnds.push(new Date(temp.getFullYear(), temp.getMonth() + 1, 0));
    temp.setMonth(temp.getMonth() + step);
  }

  const currentLastDay = new Date(maxDate.getFullYear(), maxDate.getMonth() + 1, 0);
  const last = monthEnds[monthEnds.length - 1];
  if (!last || last.getFullYear() !== currentLastDay.getFullYear() || last.getMonth() !== currentLastDay.getMonth()) {
    monthEnds.push(currentLastDay);
  }

  return monthEnds;
}

export function buildMetricSummary(input: {
  currentHolding: number;
  cumulativePurchase: number;
  activeDailyCost: number;
  annualSubscription: number;
  monthSubscription: number;
  statusCounts: StatusCountRow[];
}) {
  const countFor = (status: string) => input.statusCounts.find((row) => row.status === status)?.count ?? 0;
  const activeCount = countFor("ACTIVE");
  const retiredCount = countFor("RETIRED");
  const soldCount = countFor("SOLD");
  const lostCount = countFor("LOST");

  return {
    currentHolding: input.currentHolding,
    cumulativePurchase: input.cumulativePurchase,
    activeDailyCost: input.activeDailyCost,
    assetCount: activeCount + retiredCount + soldCount + lostCount,
    activeCount,
    retiredCount,
    soldCount,
    lostCount,
    annualSubscription: input.annualSubscription,
    monthSubscription: input.monthSubscription
  };
}

export function buildCategoryDistribution(groupedRows: CategoryDistributionRow[], categories: CategoryNameRow[]) {
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  return groupedRows.map((row) => ({
    name: row.categoryId ? categoryNames.get(row.categoryId) ?? "未分类" : "未分类",
    value: row.value,
    count: row.count
  }));
}

export async function getDashboard() {
  const repository = prismaStatisticsRepository;
  const now = new Date();
  const today = startOfToday();
  const toUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const yearFromUTC = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));

  const yearFilters = (scope: StatisticsScope): StatisticsFilters => ({
    scope,
    preset: "year",
    from: yearFromUTC,
    to: toUTC,
    comparison: "none",
  });
  const allFilters = (scope: StatisticsScope): StatisticsFilters => {
    const from = scope === "assets" ? yearFromUTC : toUTC;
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
    // 游戏库摘要
    gameTotalInvested: metricValue(games, "total-invested") ?? 0,
    gameOwnedCount: metricValue(games, "owned-count") ?? 0,
    gameTotalPlaytimeHours: metricValue(games, "total-playtime-hours") ?? 0,
    gameOverallHourlyCost: metricValue(games, "overall-hourly-cost")
  };

  // 分类分布：当前持有实物资产，按总投入（已解析真实分类名）
  const categoryDistribution = assets.distributions
    .filter((d) => d.key.startsWith("category-"))
    .map((d) => ({ name: d.name, value: d.value, count: d.count ?? 0 }));

  // 首页核心趋势：三域各取「今年 / 全部」两套，统一为 { name, value }
  const toTrend = (trends: Record<string, SeriesPoint[]> | undefined, key: string) =>
    (trends?.[key] ?? []).map((point) => ({ name: point.label, value: point.values["value"] ?? 0 }));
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
      thisYear: toTrend(overview.games.trends, "new-invested"),
      all: toTrend(allReport.overview?.games.trends, "new-invested")
    }
  };

  // 提醒编排（保留原有逻辑）
  const actionableSubscriptions = dashboardSubscriptions.filter((asset) => {
    if (!asset.nextRenewalDate) return false;
    if (asset.billingCycle === "ONE_TIME") return false;
    if (asset.subStatus === "cancelled" || asset.subStatus === "lifetime") return false;
    return true;
  });
  const upcomingRenewals = actionableSubscriptions
    .map((asset) => ({
      id: `renewal-${asset.id}`,
      assetId: asset.id,
      title: asset.name,
      type: "即将续费" as const,
      amount: asset.price,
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
      amount: asset.price,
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
