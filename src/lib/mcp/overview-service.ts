/**
 * MCP 只读总览：让 agent 在回答“我一共有多少资产、花了多少钱”时
 * 直接获得与首页一致的实物资产成本口径，不需要自己逐条汇总。
 */

import { prisma } from "../prisma";
import { estimateSubscriptionCosts } from "../subscription-cost";
import { isRecurringSubscriptionActive } from "../subscription-state";

function round(value: number) {
  return Math.round(value * 100) / 100;
}

export async function getMcpOverview(now = new Date()) {
  const physical = { deletedAt: null, isSubscription: false } as const;

  const [assetTotals, statusGroups, addOnTotals, maintenanceTotals, categoryGroups, categories, subscriptions] = await Promise.all([
    prisma.asset.aggregate({ where: physical, _count: { _all: true }, _sum: { price: true, soldPrice: true } }),
    prisma.asset.groupBy({ by: ["status"], where: physical, _count: { _all: true } }),
    prisma.addOn.aggregate({ where: { includeInCost: true, asset: physical }, _sum: { amount: true } }),
    prisma.maintenanceRecord.aggregate({ where: { includeInCost: true, asset: physical }, _sum: { cost: true } }),
    prisma.asset.groupBy({ by: ["categoryId"], where: physical, _count: { _all: true }, _sum: { price: true } }),
    prisma.category.findMany({ select: { id: true, name: true } }),
    prisma.asset.findMany({
      where: { deletedAt: null, isSubscription: true },
      select: {
        id: true, name: true, status: true, subStatus: true, billingCycle: true, price: true,
        purchaseDate: true, nextRenewalDate: true, serviceExpiresAt: true,
        autoRenew: true, renewalMode: true, renewalPrice: true,
        subscriptionBills: {
          where: { status: "paid" }, orderBy: { periodEnd: "desc" }, take: 5,
          select: { amount: true, status: true, periodStart: true, periodEnd: true }
        }
      }
    })
  ]);

  const statusCounts = { ACTIVE: 0, SOLD: 0, RETIRED: 0, LOST: 0 };
  for (const group of statusGroups) statusCounts[group.status] = group._count._all;

  const purchasePrice = assetTotals._sum.price ?? 0;
  const addOns = addOnTotals._sum.amount ?? 0;
  const maintenance = maintenanceTotals._sum.cost ?? 0;
  const soldProceeds = assetTotals._sum.soldPrice ?? 0;
  const totalInvested = purchasePrice + addOns + maintenance;

  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const categoryBreakdown = categoryGroups
    .map((group) => ({
      id: group.categoryId,
      name: group.categoryId ? categoryNames.get(group.categoryId) ?? "未知分类" : "未分类",
      count: group._count._all,
      purchaseTotal: round(group._sum.price ?? 0)
    }))
    .sort((a, b) => b.count - a.count || b.purchaseTotal - a.purchaseTotal);

  const activeSubscriptions = subscriptions.filter((subscription) => isRecurringSubscriptionActive(subscription, now));
  const subscriptionCosts = activeSubscriptions.map((subscription) => estimateSubscriptionCosts(subscription));
  const sum = (key: "annual" | "monthly") => subscriptionCosts.reduce((total, cost) => total + (cost[key] ?? 0), 0);

  return {
    generatedAt: now.toISOString(),
    assets: {
      total: assetTotals._count._all,
      byStatus: statusCounts
    },
    costs: {
      purchasePrice: round(purchasePrice),
      addOns: round(addOns),
      maintenance: round(maintenance),
      totalInvested: round(totalInvested),
      soldProceeds: round(soldProceeds),
      netInvested: round(totalInvested - soldProceeds)
    },
    categories: categoryBreakdown,
    subscriptions: {
      total: subscriptions.length,
      activeCount: activeSubscriptions.length,
      monthlyEquivalent: round(sum("monthly")),
      annualEquivalent: round(sum("annual"))
    }
  };
}
