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

export async function getDashboard() {
  const assets = await prisma.asset.findMany({
    where: { deletedAt: null },
    include: { category: true }
  });
  const subscriptions = assets.filter((asset) => asset.isSubscription);
  const physicalAssets = assets.filter((asset) => !asset.isSubscription);
  const today = startOfToday();
  const currentHolding = physicalAssets.reduce((sum, asset) => sum + currentAssetAmount(asset), 0);
  const cumulativePurchase = assets.reduce((sum, asset) => sum + asset.price, 0);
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
  const categoryDistribution = Object.values(
    physicalAssets.reduce<Record<string, { name: string; value: number; count: number }>>((acc, asset) => {
      const key = asset.category?.name ?? "未分类";
      acc[key] ??= { name: key, value: 0, count: 0 };
      acc[key].value += asset.price;
      acc[key].count += 1;
      return acc;
    }, {})
  );
  const highValueAssets = [...physicalAssets].sort((a, b) => b.price - a.price).slice(0, 5);
  const costRank = [...physicalAssets].sort((a, b) => dailyCost(b) - dailyCost(a)).slice(0, 5);
  const recentAssets = [...assets].sort((a, b) => {
    const dateA = a.purchaseDate ? a.purchaseDate.getTime() : 0;
    const dateB = b.purchaseDate ? b.purchaseDate.getTime() : 0;
    if (dateB !== dateA) {
      return dateB - dateA;
    }
    return b.createdAt.getTime() - a.createdAt.getTime();
  }).slice(0, 6);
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
  // 计算今年趋势 (仅展示今年已过去的月份)
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth(); // 0-indexed
  const thisYearTrend = Array.from({ length: currentMonth + 1 }).map((_, index) => {
    const date = new Date(currentYear, index + 1, 0); // last day of month
    const value = assets
      .filter((asset) => asset.purchaseDate && asset.purchaseDate <= date)
      .reduce((sum, asset) => sum + asset.price, 0);
    return { name: `${index + 1}月`, value };
  });

  // 计算全部历史趋势
  const purchaseDates = assets.map((a) => a.purchaseDate).filter((d): d is Date => !!d);
  let minDate = new Date();
  if (purchaseDates.length > 0) {
    minDate = new Date(Math.min(...purchaseDates.map((d) => d.getTime())));
  } else {
    minDate.setMonth(minDate.getMonth() - 11);
  }

  const maxDate = new Date();
  const totalMonths = (maxDate.getFullYear() - minDate.getFullYear()) * 12 + (maxDate.getMonth() - minDate.getMonth());

  // 动态步长采样逻辑
  let step = 1;
  if (totalMonths > 60) {
    step = 6;
  } else if (totalMonths > 36) {
    step = 3;
  } else if (totalMonths > 18) {
    step = 2;
  }

  const allTrend: { name: string; value: number }[] = [];
  const temp = new Date(minDate.getFullYear(), minDate.getMonth(), 1);

  while (temp < maxDate) {
    const lastDayOfMonth = new Date(temp.getFullYear(), temp.getMonth() + 1, 0);
    const value = assets
      .filter((asset) => asset.purchaseDate && asset.purchaseDate <= lastDayOfMonth)
      .reduce((sum, asset) => sum + asset.price, 0);

    const yearShort = lastDayOfMonth.getFullYear().toString().slice(-2);
    const monthLabel = lastDayOfMonth.getMonth() + 1;
    const name = `${yearShort}年${monthLabel}月`;
    allTrend.push({ name, value });

    temp.setMonth(temp.getMonth() + step);
  }

  // 确保最后一个点一定是当前月份
  const currentLastDay = new Date(maxDate.getFullYear(), maxDate.getMonth() + 1, 0);
  const lastPointName = `${maxDate.getFullYear().toString().slice(-2)}年${maxDate.getMonth() + 1}月`;
  if (allTrend.length === 0 || allTrend[allTrend.length - 1].name !== lastPointName) {
    const value = assets
      .filter((asset) => asset.purchaseDate && asset.purchaseDate <= currentLastDay)
      .reduce((sum, asset) => sum + asset.price, 0);
    allTrend.push({ name: lastPointName, value });
  }

  return {
    metrics: {
      currentHolding,
      cumulativePurchase,
      activeDailyCost,
      assetCount: physicalAssets.length,
      activeCount: physicalAssets.filter((asset) => asset.status === "ACTIVE").length,
      retiredCount: physicalAssets.filter((asset) => asset.status === "RETIRED").length,
      soldCount: physicalAssets.filter((asset) => asset.status === "SOLD").length,
      lostCount: physicalAssets.filter((asset) => asset.status === "LOST").length,
      annualSubscription,
      monthSubscription
    },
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
