import { loadGameAddOnExpiryFacts } from "@/lib/games/add-on-expiry";
import { prisma } from "@/lib/prisma";
import { buildDashboardRecentItems } from "@/lib/dashboard-recent-items";
import { createRequestStatisticsRepository, prismaStatisticsRepository, type StatisticsRepository } from "@/lib/statistics/repository";
import { subscriptionPaidTotal } from "@/lib/statistics/subscription-statistics";
import { getDashboardStatistics, getStatisticsReport } from "@/lib/statistics/service";
import type { DomainStatistics, SeriesPoint, StatisticsFilters, StatisticsScope } from "@/lib/statistics/types";

async function loadDashboardAssets() {
  return prisma.asset.findMany({
    where: { deletedAt: null, isSubscription: false },
    select: {
      id: true,
      name: true,
      status: true,
      price: true,
      purchaseDate: true,
      warrantyExpireDate: true,
      isSubscription: true,
      billingCycle: true,
      nextRenewalDate: true,
      subStatus: true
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
      serviceExpiresAt: true,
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

async function loadDashboardReminders() {
  return prisma.reminder.findMany({
    where: { status: "OPEN", type: { in: ["CUSTOM", "MAINTENANCE"] } },
    orderBy: { date: "asc" },
    select: { id: true, title: true, type: true, status: true, date: true, assetId: true,
      asset: { select: { id: true, name: true, deletedAt: true } } }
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

const dashboardLoaders = { loadRecentAssets, loadHighValueAssets, loadDashboardAssets, loadDashboardSubscriptions, loadDashboardReminders, loadGameAddOns: (now: Date) => loadGameAddOnExpiryFacts(prisma, now) };

type DashboardDependencies = {
  repository?: StatisticsRepository;
  now?: Date;
  loaders?: Omit<typeof dashboardLoaders, "loadGameAddOns"> & Partial<Pick<typeof dashboardLoaders, "loadGameAddOns">>;
};

export async function getDashboard(deps: DashboardDependencies = {}) {
  const repository = createRequestStatisticsRepository(deps.repository ?? prismaStatisticsRepository);
  const now = deps.now ?? new Date();
  const loaders = deps.loaders ?? dashboardLoaders;
  const toUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const earliestEvent = await repository.earliestEventDate();

  const allFilters = (scope: StatisticsScope): StatisticsFilters => {
    // 「全部」范围从最早事件日期（或较宽默认）到今天
    const from = earliestEvent ?? new Date(toUTC.getTime() - 10 * 365 * 86400000);
    return { scope, preset: "all", from, to: toUTC, comparison: "none" };
  };

  const [gameAddOns, overview, allReport, subscriptionRows, recentAssets, highValueAssets, dashboardAssets, dashboardSubscriptions, dashboardReminders] = await Promise.all([
    loaders.loadGameAddOns?.(now) ?? Promise.resolve([]),
    getDashboardStatistics({ repository, now }),
    getStatisticsReport(allFilters("overview"), { repository, now, trendsOnly: true }),
    repository.loadSubscriptionRows().catch(() => null),
    loaders.loadRecentAssets(),
    loaders.loadHighValueAssets(),
    loaders.loadDashboardAssets(),
    loaders.loadDashboardSubscriptions(),
    loaders.loadDashboardReminders()
  ]);

  const assets = overview.assets;
  const subscriptions = overview.subscriptions;
  const games = overview.games;

  const metricValue = (domain: DomainStatistics, key: string) => domain.error ? null : domain.metrics.find((m) => m.key === key)?.value ?? null;
  const statusCount = (status: string) => assets.error ? null : assets.distributions.find((d) => d.key === `status-${status}`)?.value ?? 0;

  const activeDailyCost = metricValue(assets, "active-daily-cost");
  const annualSubscription = metricValue(subscriptions, "annual-estimate");
  const monthSubscription = metricValue(subscriptions, "monthly-estimate");
  const actualPaidThisMonth = subscriptions.error || !subscriptionRows ? null : subscriptionPaidTotal(subscriptionRows.bills,
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), toUTC);
  const renewalsSoonCount = metricValue(subscriptions, "renewals-soon-count");

  const metrics = {
    // 主指标：当前持有购入金额（只统计原始购买价）
    currentHeldPurchase: metricValue(assets, "current-held-purchase"),
    // 辅助指标：当前持有总投入（纳入计入成本的附加项与维护费用）
    currentHeldTotal: metricValue(assets, "current-held-total"),
    activeDailyCost,
    assetCount: metricValue(assets, "held-count"),
    activeCount: statusCount("ACTIVE"),
    retiredCount: statusCount("RETIRED"),
    soldCount: statusCount("SOLD"),
    lostCount: statusCount("LOST"),
    annualSubscription,
    monthSubscription,
    actualPaidThisMonth,
    renewalsSoonCount,
    // 游戏库摘要（消费 Task 9 新指标键）
    gameTotalInvested: metricValue(games, "total-invested"),
    gameCurrentCollectionCount: metricValue(games, "current-collection-count"),
    gameCurrentInvested: metricValue(games, "current-invested"),
    gameYearNetSpend: metricValue(games, "period-net-spend")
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

  const dashboardRecentItems = buildDashboardRecentItems({
    assets: dashboardAssets, subscriptions: dashboardSubscriptions, reminders: dashboardReminders, gameAddOns, now
  });
  const reminderAssets = [...dashboardAssets, ...dashboardSubscriptions].map(({ id, name }) => ({ id, name }));

  return {
    errors: [assets.error && "实物资产统计暂不可用", subscriptions.error && "订阅统计暂不可用", games.error && "游戏统计暂不可用"].filter((message): message is string => Boolean(message)),
    metrics,
    categoryDistribution,
    highValueAssets,
    recentAssets,
    dashboardInsightItems: dashboardRecentItems.items,
    dashboardRecentItems,
    reminderAssets,
    domainTrends
  };
}
