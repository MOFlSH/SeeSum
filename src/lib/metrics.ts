import { prisma } from "@/lib/prisma";
import { dailyCost } from "@/lib/format";

export async function getDashboard() {
  const assets = await prisma.asset.findMany({
    where: { deletedAt: null },
    include: { category: true, location: true, tags: { include: { tag: true } }, addOns: true, maintenanceRecords: true }
  });
  const reminders = await prisma.reminder.findMany({
    where: { status: "OPEN" },
    orderBy: { date: "asc" },
    include: { asset: true },
    take: 8
  });
  const subscriptions = assets.filter((asset) => asset.isSubscription);
  const physicalAssets = assets.filter((asset) => !asset.isSubscription);
  const currentHolding = physicalAssets.reduce((sum, asset) => {
    if (asset.status === "LOST") return sum;
    if (asset.status === "SOLD") return sum + (asset.soldPrice ?? 0);
    return sum + asset.price;
  }, 0);
  const cumulativePurchase = assets.reduce((sum, asset) => sum + asset.price, 0);
  const activeDailyCost = physicalAssets.filter((asset) => asset.status !== "LOST").reduce((sum, asset) => sum + dailyCost(asset), 0);
  const annualSubscription = subscriptions.reduce((sum, asset) => {
    if (asset.billingCycle === "MONTHLY") return sum + asset.price * 12;
    if (asset.billingCycle === "QUARTERLY") return sum + asset.price * 4;
    if (asset.billingCycle === "HALF_YEARLY") return sum + asset.price * 2;
    if (asset.billingCycle === "YEARLY") return sum + asset.price;
    return sum;
  }, 0);
  const monthSubscription = annualSubscription / 12;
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
  const recentAssets = [...assets].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 6);
  const trend = Array.from({ length: 6 }).map((_, index) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - index));
    const value = assets
      .filter((asset) => asset.purchaseDate && asset.purchaseDate <= date)
      .reduce((sum, asset) => sum + asset.price, 0);
    return { name: `${date.getMonth() + 1}月`, value };
  });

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
    reminders,
    subscriptions,
    trend
  };
}
