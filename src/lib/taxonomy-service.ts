import type { PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";

/** 分类仍覆盖资产与订阅；只把计入成本的金额下推聚合，不加载关系明细。 */
export async function getTaxonomyOverview(db: PrismaClient = prisma) {
  const [categories, tags, prices, addOns, maintenance, tagCounts] = await Promise.all([
    db.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.tag.findMany({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
    db.asset.groupBy({ by: ["categoryId"], where: { deletedAt: null }, _count: { _all: true }, _sum: { price: true } }),
    db.addOn.groupBy({ by: ["assetId"], where: { includeInCost: true, asset: { deletedAt: null } }, _sum: { amount: true } }),
    db.maintenanceRecord.groupBy({ by: ["assetId"], where: { includeInCost: true, asset: { deletedAt: null } }, _sum: { cost: true } }),
    db.assetTag.groupBy({ by: ["tagId"], where: { asset: { deletedAt: null } }, _count: { _all: true } }),
  ]);
  // 子表按所属资产汇总，映射时只读取有附加成本的资产 ID 与分类。
  const costAssetIds = [...new Set([...addOns.map(row => row.assetId), ...maintenance.map(row => row.assetId)])];
  const parents = costAssetIds.length ? await db.asset.findMany({ where: { id: { in: costAssetIds }, deletedAt: null }, select: { id: true, categoryId: true } }) : [];
  const categoryByAsset = new Map(parents.map(row => [row.id, row.categoryId]));
  const totals = new Map(prices.map(row => [row.categoryId, { count: row._count._all, total: row._sum.price ?? 0 }]));
  for (const row of addOns) {
    const item = totals.get(categoryByAsset.get(row.assetId) ?? null);
    if (item) item.total += row._sum.amount ?? 0;
  }
  for (const row of maintenance) {
    const item = totals.get(categoryByAsset.get(row.assetId) ?? null);
    if (item) item.total += row._sum.cost ?? 0;
  }
  const byTag = new Map(tagCounts.map(row => [row.tagId, row._count._all]));
  return { categories: categories.map(row => ({ ...row, assetCount: totals.get(row.id)?.count ?? 0, totalCost: totals.get(row.id)?.total ?? 0 })),
    tags: tags.map(row => ({ ...row, assetCount: byTag.get(row.id) ?? 0 })),
    summary: { categoryCount: categories.length, tagCount: tags.length, uncategorizedAssetCount: totals.get(null)?.count ?? 0, disabledCategoryCount: categories.filter(row => !row.isEnabled).length },
  };
}
