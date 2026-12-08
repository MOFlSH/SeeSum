import type { Prisma, PrismaClient } from "@prisma/client";
import { groupAssetsByCategory, sortAssets, type AssetSortKey } from "./asset-sort";
import { currentAssetAmount } from "./cost-utils";
import { dailyCost } from "./format";
import { paginate, type Pagination } from "./pagination";
import { prisma } from "./prisma";

/** 全集合只读取排序/摘要字段，成本由数据库聚合；仅当前页读取卡片及编辑字段。 */
export async function listAssetPage(where: Prisma.AssetWhereInput, sort: AssetSortKey, pagination: Pagination, db: PrismaClient = prisma) {
  const [rows, addOns, maintenance] = await Promise.all([
    db.asset.findMany({ where, select: {
      id: true, name: true, price: true, status: true, purchaseDate: true, createdAt: true,
      soldDate: true, soldPrice: true, retiredDate: true, lostDate: true,
      category: { select: { id: true, name: true, sortOrder: true } },
    } }),
    db.addOn.groupBy({ by: ["assetId"], where: { asset: where, includeInCost: true }, _sum: { amount: true } }),
    db.maintenanceRecord.groupBy({ by: ["assetId"], where: { asset: where, includeInCost: true }, _sum: { cost: true } }),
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
    if (row.status === "ACTIVE") { summary.activeCount++; summary.daily += dailyCost(row); }
    if (row.status === "RETIRED") summary.retiredCount++;
    if (row.status === "SOLD") summary.soldCount++;
  }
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
  }), summary };
}
