import type { PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";
import { descendantLocationIds } from "./locations";
import { AssetWriteError } from "./asset-service";
import type { Pagination } from "./pagination";

const physicalAssets = { deletedAt: null, isSubscription: false } as const;

/** 元数据和金额由分组统计生成，树的每个节点只向父级汇总一次。 */
export async function getLocationsOverview(db: PrismaClient = prisma) {
  const [locations, groups] = await Promise.all([
    db.location.findMany({ where: { isArchived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.asset.groupBy({ by: ["locationId", "status"], where: physicalAssets, _count: { _all: true }, _sum: { price: true } }),
  ]);
  const direct = new Map<string, { count: number; value: number }>();
  let unsetAssetCount = 0;
  let locatedAssetValue = 0;
  for (const group of groups) {
    if (!group.locationId) { unsetAssetCount += group._count._all; continue; }
    const heldValue = group.status === "ACTIVE" || group.status === "RETIRED" ? group._sum.price ?? 0 : 0;
    locatedAssetValue += heldValue;
    const stats = direct.get(group.locationId) ?? { count: 0, value: 0 };
    stats.count += group._count._all; stats.value += heldValue; direct.set(group.locationId, stats);
  }
  const nodes = new Map(locations.map(location => [location.id, { ...location,
    directAssetCount: direct.get(location.id)?.count ?? 0, directAssetValue: direct.get(location.id)?.value ?? 0,
    totalAssetCount: direct.get(location.id)?.count ?? 0, totalAssetValue: direct.get(location.id)?.value ?? 0, childCount: 0,
  }]));
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) parent.childCount++;
  }
  const remaining = new Map([...nodes.values()].map(node => [node.id, node.childCount]));
  const queue = [...nodes.values()].filter(node => node.childCount === 0);
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (!parent) continue;
    parent.totalAssetCount += node.totalAssetCount;
    parent.totalAssetValue += node.totalAssetValue;
    remaining.set(parent.id, remaining.get(parent.id)! - 1);
    if (remaining.get(parent.id) === 0) queue.push(parent);
  }
  const items = [...nodes.values()];
  return { locations: items, summary: { locationCount: items.length,
    usedLocationCount: items.filter(item => item.totalAssetCount > 0).length, unsetAssetCount, locatedAssetValue } };
}

export async function listLocationAssets(locationId: string, includeChildren: boolean, pagination: Pagination, db: PrismaClient = prisma) {
  let ids = [locationId];
  if (locationId !== "unset") {
    const locations = await db.location.findMany({ where: { isArchived: false }, select: { id: true, name: true, parentId: true } });
    if (!locations.some(row => row.id === locationId)) throw new AssetWriteError("位置不存在");
    if (includeChildren) ids = descendantLocationIds(locations, locationId);
  }
  const where = { ...physicalAssets, locationId: locationId === "unset" ? null : { in: ids } };
  const total = await db.asset.count({ where });
  const page = Math.min(pagination.page, Math.max(1, Math.ceil(total / pagination.pageSize)));
  const assets = await db.asset.findMany({ where, take: pagination.pageSize, skip: (page - 1) * pagination.pageSize,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: { id: true, name: true, assetCode: true, status: true, price: true, coverImage: true, locationId: true, category: { select: { name: true } } },
  });
  return { assets, total, page, pageSize: pagination.pageSize };
}

export async function matchLocationAssets(search: string, db: PrismaClient = prisma) {
  const rows = await db.asset.groupBy({ by: ["locationId"], where: { ...physicalAssets, locationId: { not: null },
    OR: [{ name: { contains: search } }, { assetCode: { contains: search } }],
  } });
  return { matchedLocationIds: rows.flatMap(row => row.locationId ? [row.locationId] : []) };
}

export async function moveLocationAssets(input: { assetIds?: string[]; sourceLocationId?: string; locationId: string | null }, db: PrismaClient = prisma) {
  return db.$transaction(async tx => {
    if (input.locationId && !await tx.location.findFirst({ where: { id: input.locationId, isArchived: false }, select: { id: true } })) throw new AssetWriteError("目标位置不存在");
    if (input.sourceLocationId && !await tx.location.findFirst({ where: { id: input.sourceLocationId, isArchived: false }, select: { id: true } })) throw new AssetWriteError("原位置不存在");
    if (!input.sourceLocationId && !input.assetIds?.length) throw new AssetWriteError("请选择要移动的资产", 400);
    const result = await tx.asset.updateMany({ where: { ...physicalAssets,
      ...(input.sourceLocationId ? { locationId: input.sourceLocationId } : { id: { in: input.assetIds } }),
    }, data: { locationId: input.locationId } });
    return { ok: true, movedCount: result.count };
  });
}
