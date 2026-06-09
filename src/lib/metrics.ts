import { prisma } from "@/lib/prisma";
import { dailyCost } from "@/lib/format";
import { currentAssetAmount } from "@/lib/cost-utils";
import type { DashboardInsightItem } from "@/lib/dashboard-insight-dismissal";
import { estimateSubscriptionCosts } from "@/lib/subscription-cost";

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
  const [
    physicalAssets,
    subscriptions,
    trendAssets,
    recentAssets,
    highValueAssets,
    cumulativePurchaseAggregate,
    currentHoldingAggregate,
    statusGroups,
    categoryGroups
  ] = await Promise.all([
    loadDashboardAssets(),
    loadDashboardSubscriptions(),
    loadTrendAssets(),
    loadRecentAssets(),
    loadHighValueAssets(),
    prisma.asset.aggregate({ where: { deletedAt: null }, _sum: { price: true } }),
    prisma.asset.aggregate({ where: { deletedAt: null, isSubscription: false, status: { in: ["ACTIVE", "RETIRED"] } }, _sum: { price: true } }),
    prisma.asset.groupBy({ by: ["status"], where: { deletedAt: null, isSubscription: false }, _count: { _all: true } }),
    prisma.asset.groupBy({ by: ["categoryId"], where: { deletedAt: null, isSubscription: false }, _sum: { price: true }, _count: { _all: true } })
  ]);

  const categoryIds = categoryGroups.map((row) => row.categoryId).filter((id): id is string => !!id);
  const categoryRows = categoryIds.length > 0
    ? await prisma.category.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } })
    : [];
  const today = startOfToday();
  const activeDailyCost = physicalAssets.filter((asset) => asset.status !== "LOST").reduce((sum, asset) => sum + dailyCost(asset), 0);
  const billableSubscriptions = subscriptions.filter((asset) => {
    if (asset.status !== "ACTIVE") return false;
    if (asset.billingCycle === "ONE_TIME") return false;
    if (asset.subStatus === "cancelled" || asset.subStatus === "lifetime") return false;
    return true;
  });
  const subscriptionSpend = billableSubscriptions.reduce(
    (sum, asset) => {
      const cost = estimateSubscriptionCosts(asset);
      return {
        annual: sum.annual + (cost.annual ?? 0),
        monthly: sum.monthly + (cost.monthly ?? 0)
      };
    },
    { annual: 0, monthly: 0 }
  );
  const annualSubscription = subscriptionSpend.annual;
  const monthSubscription = subscriptionSpend.monthly;
  const metrics = buildMetricSummary({
    currentHolding: currentHoldingAggregate._sum.price ?? 0,
    cumulativePurchase: cumulativePurchaseAggregate._sum.price ?? 0,
    activeDailyCost,
    annualSubscription,
    monthSubscription,
    statusCounts: statusGroups.map((row) => ({ status: row.status, count: row._count._all }))
  });
  const categoryDistribution = buildCategoryDistribution(
    categoryGroups.map((row) => ({ categoryId: row.categoryId, value: row._sum.price ?? 0, count: row._count._all })),
    categoryRows
  );
  const costRank = [...physicalAssets].sort((a, b) => dailyCost(b) - dailyCost(a)).slice(0, 5);
  const actionableSubscriptions = subscriptions.filter((asset) => {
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
  const expiringWarranties = physicalAssets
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
  const overdueWarranties = physicalAssets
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
  const dashboardItems: DashboardInsightItem[] = [
    ...upcomingRenewals,
    ...expiringWarranties,
    ...overdueRenewals,
    ...overdueWarranties
  ];
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth();
  const thisYearTrend = cumulativeValueAtMonthEnds(
    trendAssets,
    Array.from({ length: currentMonth + 1 }, (_, index) => new Date(currentYear, index + 1, 0)),
    (_, index) => `${index + 1}月`
  );
  const allTrend = cumulativeValueAtMonthEnds(
    trendAssets,
    allTrendMonthEnds(trendAssets),
    (date) => `${date.getFullYear().toString().slice(-2)}年${date.getMonth() + 1}月`
  );

  return {
    metrics,
    categoryDistribution,
    highValueAssets,
    costRank,
    recentAssets,
    subscriptions,
    dashboardInsightItems: dashboardItems,
    thisYearTrend,
    allTrend
  };
}
