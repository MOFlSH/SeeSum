import type { Prisma, PrismaClient } from "@prisma/client";
import { groupAssetsByCategory, sortAssets, type AssetSortKey } from "./asset-sort";
import { currentAssetAmount } from "./cost-utils";
import { dailyCost } from "./format";
import { paginate, type Pagination } from "./pagination";
import { prisma } from "./prisma";

/** 全集合只读取排序/摘要字段，成本由数据库聚合；仅当前页读取卡片及编辑字段。 */
export async function listAssetPage(where: Prisma.AssetWhereInput, sort: AssetSortKey, pagination: Pagination, db: PrismaClient = prisma) {
  // 状态入口计数保留搜索/分类/标签/位置等条件，但排除当前 status 条件，
  // 这样点击「服役中」后仍能看到「已卖出 2」而不是变成 0。
  const statusScopedWhere: Prisma.AssetWhereInput = { ...where, status: undefined };
  const [rows, addOns, maintenance, statusGroups] = await Promise.all([
    db.asset.findMany({ where, select: {
      id: true, name: true, price: true, status: true, purchaseDate: true, createdAt: true,
      soldDate: true, soldPrice: true, retiredDate: true, lostDate: true,
      category: { select: { id: true, name: true, sortOrder: true } },
    } }),
    db.addOn.groupBy({ by: ["assetId"], where: { asset: where, includeInCost: true }, _sum: { amount: true } }),
    db.maintenanceRecord.groupBy({ by: ["assetId"], where: { asset: where, includeInCost: true }, _sum: { cost: true } }),
    db.asset.groupBy({ by: ["status"], where: statusScopedWhere, _count: { _all: true } }),
  ]);
  const addOnCosts = new Map(addOns.map(row => [row.assetId, row._sum.amount ?? 0]));
  const maintenanceCosts = new Map(maintenance.map(row => [row.assetId, row._sum.cost ?? 0]));
  const indexed = rows.map(row => ({ ...row, costTotals: {
    addOnsIncluded: addOnCosts.get(row.id) ?? 0,
    maintenanceIncluded: maintenanceCosts.get(row.id) ?? 0,
  } }));
  const summary = { amount: 0, daily: 0, activeCount: 0, retiredCount: 0, soldCount: 0 };
  for (const row of indexed) {
    summary.amount += currentAssetAmount(row);
    if (row.status === "ACTIVE") {
      summary.activeCount++;
      // 缺少购买日期（或结束日期）的资产不参与日均汇总，但仍计入数量与金额。
      const cost = dailyCost(row);
      if (cost !== null) summary.daily += cost;
    }
    if (row.status === "RETIRED") summary.retiredCount++;
    if (row.status === "SOLD") summary.soldCount++;
  }
  const statusCounts = { ACTIVE: 0, RETIRED: 0, SOLD: 0, LOST: 0 };
  for (const group of statusGroups) statusCounts[group.status as keyof typeof statusCounts] = group._count._all;
  const sorted = sort === "category" ? groupAssetsByCategory(indexed).flatMap(group => group.assets) : sortAssets(indexed, sort);
  const result = paginate(sorted, pagination);
  const pageRows = result.items.length ? await db.asset.findMany({
    where: { ...where, id: { in: result.items.map(row => row.id) } },
    include: { category: true, location: { include: { parent: true } }, tags: { include: { tag: true } } },
  }) : [];
  const byId = new Map(pageRows.map(row => [row.id, row]));
  return { ...result, items: result.items.flatMap(row => {
    const asset = byId.get(row.id);
    return asset ? [{ ...asset, costTotals: row.costTotals }] : [];
  }), summary, statusCounts };
}
