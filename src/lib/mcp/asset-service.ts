import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { createAssetSchema, listAssetsSchema, updateAssetSchema, type AssetFields } from "./schemas";

export class McpAssetError extends Error {}

export const mcpAssetSelect = {
  id: true, assetCode: true, name: true, description: true, status: true,
  price: true, purchaseDate: true, purchaseChannel: true, orderNumber: true,
  serialNumber: true, warrantyExpireDate: true, notes: true, coverImage: true,
  soldPrice: true, soldDate: true, retiredDate: true, lostDate: true,
  categoryId: true, locationId: true, updatedAt: true,
  category: { select: { id: true, name: true } },
  location: { select: { id: true, name: true } },
  tags: { select: { tagId: true, tag: { select: { name: true } } } }
} satisfies Prisma.AssetSelect;

export async function requireMcpAsset(tx: Prisma.TransactionClient, id: string, expectedUpdatedAt?: string) {
  const asset = await tx.asset.findFirst({ where: { id, deletedAt: null, isSubscription: false }, select: mcpAssetSelect });
  if (!asset) throw new McpAssetError("资产不存在、已进入回收站或属于订阅服务");
  if (expectedUpdatedAt && asset.updatedAt.toISOString() !== expectedUpdatedAt) {
    throw new McpAssetError("资产已被其他操作修改，请重新读取详情并核对变更");
  }
  return asset;
}

async function validateReferences(tx: Prisma.TransactionClient, fields: AssetFields) {
  if (fields.categoryId && !await tx.category.findFirst({ where: { id: fields.categoryId, isEnabled: true }, select: { id: true } })) {
    throw new McpAssetError("分类不存在或已停用，请先读取元数据");
  }
  if (fields.locationId && !await tx.location.findFirst({ where: { id: fields.locationId, isArchived: false }, select: { id: true } })) {
    throw new McpAssetError("位置不存在或已归档，请先读取元数据");
  }
  if (fields.tagIds && await tx.tag.count({ where: { id: { in: fields.tagIds } } }) !== fields.tagIds.length) {
    throw new McpAssetError("标签不存在，请先读取元数据");
  }
}

export function assetFieldsToData(fields: AssetFields) {
  const { tagIds: _tagIds, ...values } = fields;
  const data: Record<string, unknown> = { ...values };
  for (const key of ["purchaseDate", "warrantyExpireDate", "soldDate", "retiredDate", "lostDate"] as const) {
    if (fields[key] !== undefined) data[key] = fields[key] ? new Date(`${fields[key]}T00:00:00.000Z`) : null;
  }
  return data as Prisma.AssetUncheckedUpdateManyInput;
}

function validateLifecycle(asset: { status: string; soldPrice?: number | null; soldDate?: unknown; lostDate?: unknown; retiredDate?: unknown }) {
  if (asset.status === "SOLD" && (asset.soldPrice == null || !asset.soldDate)) throw new McpAssetError("卖出资产需要卖出价格和日期");
  if (asset.status === "LOST" && !asset.lostDate) throw new McpAssetError("丢失资产需要丢失日期");
  if (asset.status === "RETIRED" && !asset.retiredDate) throw new McpAssetError("退役资产需要退役日期");
}

// Advance the revision even when two writes land within the same millisecond.
export function nextRevision(previous: Date) {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

export async function listMcpAssets(input: unknown) {
  const { search, status, categoryId, locationId, offset, limit } = listAssetsSchema.parse(input);
  const where: Prisma.AssetWhereInput = {
    deletedAt: null, isSubscription: false, status, categoryId, locationId,
    ...(search ? { OR: [{ name: { contains: search } }, { assetCode: { contains: search } }, { serialNumber: { contains: search } }] } : {})
  };
  return prisma.$transaction(async (tx) => ({
    total: await tx.asset.count({ where }), offset, limit,
    assets: await tx.asset.findMany({
      where, skip: offset, take: limit, orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      select: { id: true, assetCode: true, name: true, status: true, price: true, coverImage: true, categoryId: true, locationId: true, updatedAt: true }
    })
  }));
}

export async function getMcpAsset(id: string) {
  return prisma.$transaction(async (tx) => {
    const asset = await requireMcpAsset(tx, id);
    const attachments = await tx.attachment.findMany({ where: { assetId: id }, take: 50, orderBy: { createdAt: "desc" }, select: { id: true, fileName: true, fileType: true, filePath: true } });
    const [addOns, maintenance] = await Promise.all([
      tx.addOn.aggregate({ where: { assetId: id, includeInCost: true }, _sum: { amount: true } }),
      tx.maintenanceRecord.aggregate({ where: { assetId: id, includeInCost: true }, _sum: { cost: true } })
    ]);
    const totalCost = asset.price + (addOns._sum.amount ?? 0) + (maintenance._sum.cost ?? 0);
    return { ...asset, attachments, totalCost, netCost: asset.status === "SOLD" ? totalCost - (asset.soldPrice ?? 0) : totalCost };
  });
}

export async function getMcpMetadata() {
  const [categories, locations, tags] = await Promise.all([
    prisma.category.findMany({ where: { isEnabled: true }, select: { id: true, name: true }, orderBy: { sortOrder: "asc" } }),
    prisma.location.findMany({ where: { isArchived: false }, select: { id: true, name: true, parentId: true }, orderBy: { sortOrder: "asc" } }),
    prisma.tag.findMany({ select: { id: true, name: true }, orderBy: { sortOrder: "asc" } })
  ]);
  return { categories, locations, tags };
}

export async function createMcpAsset(input: unknown) {
  const { fields, dryRun } = createAssetSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    await validateReferences(tx, fields);
    validateLifecycle({ status: "ACTIVE", ...fields });
    if (dryRun) return { dryRun: true, fields, message: "预览未保存；核对识别结果和用户意图后，传 dryRun: false 保存" };
    const { tagIds, ...values } = fields;
    const data = assetFieldsToData(values);
    return tx.asset.create({
      data: {
        ...data, name: fields.name,
        assetCode: `SS-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
        tags: tagIds ? { create: tagIds.map((tagId) => ({ tagId })) } : undefined
      } as Prisma.AssetUncheckedCreateInput,
      select: mcpAssetSelect
    });
  });
}

export async function updateMcpAsset(input: unknown) {
  const { assetId, expectedUpdatedAt, changes, dryRun } = updateAssetSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await requireMcpAsset(tx, assetId, expectedUpdatedAt);
    await validateReferences(tx, changes);
    const data = assetFieldsToData(changes);
    validateLifecycle({ ...before, ...changes });
    if (dryRun) return { dryRun: true, assetId, expectedUpdatedAt, before, changes };
    const updated = await tx.asset.updateMany({
      where: { id: assetId, deletedAt: null, isSubscription: false, updatedAt: new Date(expectedUpdatedAt) },
      data: { ...data, updatedAt: nextRevision(before.updatedAt) }
    });
    if (updated.count !== 1) throw new McpAssetError("资产已变更，请重新读取");
    if (changes.tagIds) {
      await tx.assetTag.deleteMany({ where: { assetId } });
      await tx.assetTag.createMany({ data: changes.tagIds.map((tagId) => ({ assetId, tagId })) });
    }
    return requireMcpAsset(tx, assetId);
  });
}

export async function trashMcpAsset(assetId: string, expectedUpdatedAt: string, dryRun: boolean) {
  return prisma.$transaction(async (tx) => {
    const asset = await requireMcpAsset(tx, assetId, expectedUpdatedAt);
    if (dryRun) return { dryRun: true, assetId, name: asset.name, action: "移入回收站" };
    const result = await tx.asset.updateMany({ where: { id: assetId, updatedAt: new Date(expectedUpdatedAt), deletedAt: null, isSubscription: false }, data: { deletedAt: new Date(), updatedAt: nextRevision(asset.updatedAt) } });
    if (result.count !== 1) throw new McpAssetError("资产已变更，请重新读取");
    return { assetId, trashed: true };
  });
}
