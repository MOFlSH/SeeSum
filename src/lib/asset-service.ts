import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { resolveIncludeInCost, syncAddOnIncludeFlags, totalInvestedCost } from "./cost-utils";
import { parseDate } from "./date";
import { targetDailyCostFromGoal } from "./daily-cost-analysis";
import { prisma } from "./prisma";

const text = z.string().nullish().transform(value => value?.trim() || null);
const money = z.preprocess(value => value === "" || value == null ? 0 : value,
  z.union([z.number(), z.string()]).transform(Number).pipe(z.number().finite().nonnegative()));
const recordDate = z.string().nullish().transform((value, context) => {
  if (!value) return null;
  const date = parseDate(value);
  if (!date || (/^\d{4}-\d{2}-\d{2}$/.test(value) && date.toISOString().slice(0, 10) !== value)) context.addIssue({ code: z.ZodIssueCode.custom, message: "日期无效" });
  return date;
});
const includeFlags = { includeInCost: z.boolean().optional(), included: z.boolean().optional() };
const maintenanceSchema = z.object({
  type: z.string().trim().min(1, "请选择维护类型"), date: recordDate, cost: money,
  ...includeFlags, provider: text, description: text, attachment: text,
});
const addOnSchema = z.object({
  name: z.string().trim().min(1, "请输入附加项名称"), type: text, amount: money,
  purchaseDate: recordDate, purchaseChannel: text, orderNumber: text,
  ...includeFlags, description: text, attachment: text,
});
const target = z.preprocess(value => value === "" || value === null ? null : value,
  z.union([z.number(), z.string()]).transform(Number).pipe(z.number().finite().positive()).nullable());
const optionalMoney = z.preprocess(value => value === "" || value == null ? null : value, money.nullable());
const optionalTarget = z.preprocess(value => value === "" || value == null ? null : value, target);
const fullAssetSchema = z.object({
  isSubscription: z.literal(false).optional(), name: z.string().trim().min(1, "请输入资产名称"),
  status: z.enum(["ACTIVE", "RETIRED", "SOLD", "LOST"]).default("ACTIVE"), price: money,
  description: text, purchaseDate: recordDate, purchaseChannel: text, orderNumber: text, serialNumber: text,
  warrantyExpireDate: recordDate, categoryId: text, locationId: text, coverImage: text, notes: text,
  soldDate: recordDate, soldPrice: optionalMoney, retiredDate: recordDate, lostDate: recordDate,
  targetType: z.preprocess(value => value || null, z.enum(["DAILY_COST", "DAYS"]).nullable()),
  targetValue: optionalTarget, targetDailyCost: optionalTarget,
  targetUnit: z.preprocess(value => value || null, z.enum(["HOUR", "DAY", "MONTH", "YEAR"]).nullable()),
  tagIds: z.array(z.string().trim().min(1)).default([]).transform(ids => [...new Set(ids)]),
});
const createAssetSchema = fullAssetSchema.extend({
  maintenanceRecords: z.array(maintenanceSchema).default([]), addOns: z.array(addOnSchema).default([]),
});

export function parseAssetBody(input: unknown) {
  return z.object({ isSubscription: z.boolean().optional() }).passthrough().parse(input);
}

export const assetDetailInclude = {
  category: true, location: { include: { parent: true } }, tags: { include: { tag: true } },
  maintenanceRecords: { orderBy: { date: "desc" } }, addOns: { orderBy: { createdAt: "desc" } },
  attachments: { orderBy: { createdAt: "desc" } }, reminders: { orderBy: { date: "asc" } },
} as const;

function assetData(input: z.infer<typeof fullAssetSchema>, totalCost: number) {
  const { tagIds: _tags, ...data } = input;
  return { ...data, isSubscription: false,
    targetDailyCost: targetDailyCostFromGoal({ ...input, totalCost }),
  };
}

async function validateAssetReferences(tx: Prisma.TransactionClient, input: z.infer<typeof fullAssetSchema>) {
  if (input.categoryId && !await tx.category.findUnique({ where: { id: input.categoryId }, select: { id: true } })) throw new AssetWriteError("分类不存在", 400);
  if (input.locationId && !await tx.location.findUnique({ where: { id: input.locationId }, select: { id: true } })) throw new AssetWriteError("位置不存在", 400);
  if (input.tagIds.length && await tx.tag.count({ where: { id: { in: input.tagIds } } }) !== input.tagIds.length) throw new AssetWriteError("标签不存在", 400);
}
const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("trash") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("status"), status: z.enum(["ACTIVE", "RETIRED", "SOLD", "LOST"]) }),
  z.object({ action: z.literal("targetDailyCost"), targetDailyCost: target }),
  z.object({ action: z.literal("cover"), coverImage: z.string().nullable().transform(value => value || null) }),
  maintenanceSchema.extend({ action: z.literal("maintenance") }),
  addOnSchema.extend({ action: z.literal("addon") }),
]);

export class AssetWriteError extends Error {
  constructor(message: string, readonly status: 400 | 404 = 404) { super(message); }
}

export function mapAssetWriteError(error: unknown) {
  if (error instanceof z.ZodError) return { status: 400, body: { error: "请求数据无效", issues: error.issues.map(issue => ({ path: issue.path, message: issue.message })) } };
  if (error instanceof AssetWriteError) return { status: error.status, body: { error: error.message } };
  return { status: 500, body: { error: "保存失败，请稍后重试" } };
}

async function requireActiveAsset(tx: Prisma.TransactionClient, id: string) {
  if (!await tx.asset.findFirst({ where: { id, deletedAt: null }, select: { id: true } })) {
    throw new AssetWriteError("资产不存在或已移入回收站");
  }
}

function maintenanceData(input: z.infer<typeof maintenanceSchema>) {
  return { type: input.type, date: input.date ?? new Date(), cost: input.cost,
    includeInCost: resolveIncludeInCost(input), provider: input.provider, description: input.description, attachment: input.attachment };
}

function addOnData(input: z.infer<typeof addOnSchema>) {
  return { name: input.name, type: input.type, amount: input.amount, purchaseDate: input.purchaseDate ?? new Date(),
    purchaseChannel: input.purchaseChannel, orderNumber: input.orderNumber,
    ...syncAddOnIncludeFlags(resolveIncludeInCost(input)), description: input.description, attachment: input.attachment };
}

/** HTTP 兼容 action 与专用记录接口共用校验和事务边界。 */
export function createAssetService(db: PrismaClient = prisma) {
  return {
    async create(input: unknown) {
      const parsed = createAssetSchema.parse(input);
      const { maintenanceRecords, addOns, ...fields } = parsed;
      const totalCost = totalInvestedCost({ price: fields.price,
        addOns: addOns.map(row => ({ amount: row.amount, includeInCost: resolveIncludeInCost(row) })),
        maintenanceRecords: maintenanceRecords.map(row => ({ cost: row.cost, includeInCost: resolveIncludeInCost(row) })),
      });
      return db.$transaction(async tx => {
        await validateAssetReferences(tx, fields);
        return tx.asset.create({ data: {
          ...assetData(fields, totalCost), assetCode: `SS-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
          tags: { create: fields.tagIds.map(tagId => ({ tagId })) },
          maintenanceRecords: { create: maintenanceRecords.map(maintenanceData) },
          addOns: { create: addOns.map(addOnData) },
        }, include: assetDetailInclude });
      });
    },
    async update(id: string, input: unknown) {
      const parsed = fullAssetSchema.parse(input);
      return db.$transaction(async tx => {
        const current = await tx.asset.findFirst({ where: { id, deletedAt: null }, select: { isSubscription: true } });
        if (!current) throw new AssetWriteError("资产不存在或已移入回收站");
        if (current.isSubscription) throw new AssetWriteError("订阅请通过订阅服务接口编辑", 400);
        await validateAssetReferences(tx, parsed);
        let totalCost = parsed.price;
        if (parsed.targetType === "DAYS") {
          const [addOns, maintenance] = await Promise.all([
            tx.addOn.aggregate({ where: { assetId: id, includeInCost: true }, _sum: { amount: true } }),
            tx.maintenanceRecord.aggregate({ where: { assetId: id, includeInCost: true }, _sum: { cost: true } }),
          ]);
          totalCost += (addOns._sum.amount ?? 0) + (maintenance._sum.cost ?? 0);
        }
        const updated = await tx.asset.updateMany({ where: { id, deletedAt: null, isSubscription: false }, data: assetData(parsed, totalCost) });
        if (!updated.count) throw new AssetWriteError("资产不存在或已移入回收站");
        await tx.assetTag.deleteMany({ where: { assetId: id } });
        if (parsed.tagIds.length) await tx.assetTag.createMany({ data: parsed.tagIds.map(tagId => ({ assetId: id, tagId })) });
        return tx.asset.findUniqueOrThrow({ where: { id }, include: assetDetailInclude });
      });
    },
    async patch(id: string, input: unknown) {
      const data = patchSchema.parse(input);
      if (data.action === "maintenance") return this.saveMaintenance(id, input);
      if (data.action === "addon") return this.saveAddOn(id, input);
      return db.$transaction(async tx => {
        if (data.action === "trash" || data.action === "restore") {
          const restoring = data.action === "restore";
          await tx.asset.updateMany({ where: { id, deletedAt: restoring ? { not: null } : null }, data: { deletedAt: restoring ? null : new Date() } });
          const asset = await tx.asset.findUnique({ where: { id } });
          if (!asset) throw new AssetWriteError("资产不存在");
          return asset;
        }
        const update: Prisma.AssetUpdateManyMutationInput = data.action === "status" ? { status: data.status }
          : data.action === "cover" ? { coverImage: data.coverImage }
          : data.targetDailyCost === null ? { targetDailyCost: null, targetType: null, targetValue: null, targetUnit: null }
          : { targetDailyCost: data.targetDailyCost, targetType: "DAILY_COST", targetValue: data.targetDailyCost, targetUnit: "DAY" };
        const result = await tx.asset.updateMany({ where: { id, deletedAt: null }, data: update });
        if (!result.count) throw new AssetWriteError("资产不存在或已移入回收站");
        return tx.asset.findUniqueOrThrow({ where: { id } });
      });
    },
    async saveMaintenance(assetId: string, input: unknown, recordId?: string) {
      const data = maintenanceData(maintenanceSchema.parse(input));
      return db.$transaction(async tx => {
        await requireActiveAsset(tx, assetId);
        if (!recordId) return tx.maintenanceRecord.create({ data: { assetId, ...data } });
        const result = await tx.maintenanceRecord.updateMany({ where: { id: recordId, assetId, asset: { deletedAt: null } }, data });
        if (!result.count) throw new AssetWriteError("维护记录不存在");
        return tx.maintenanceRecord.findUniqueOrThrow({ where: { id: recordId } });
      });
    },
    async saveAddOn(assetId: string, input: unknown, recordId?: string) {
      const data = addOnData(addOnSchema.parse(input));
      return db.$transaction(async tx => {
        await requireActiveAsset(tx, assetId);
        if (!recordId) return tx.addOn.create({ data: { assetId, ...data } });
        const result = await tx.addOn.updateMany({ where: { id: recordId, assetId, asset: { deletedAt: null } }, data });
        if (!result.count) throw new AssetWriteError("附加项不存在");
        return tx.addOn.findUniqueOrThrow({ where: { id: recordId } });
      });
    },
    async deleteMaintenance(assetId: string, recordId: string) {
      return db.$transaction(async tx => {
        await requireActiveAsset(tx, assetId);
        const result = await tx.maintenanceRecord.deleteMany({ where: { id: recordId, assetId, asset: { deletedAt: null } } });
        if (!result.count) throw new AssetWriteError("维护记录不存在");
        return { ok: true };
      });
    },
    async deleteAddOn(assetId: string, recordId: string) {
      return db.$transaction(async tx => {
        await requireActiveAsset(tx, assetId);
        const result = await tx.addOn.deleteMany({ where: { id: recordId, assetId, asset: { deletedAt: null } } });
        if (!result.count) throw new AssetWriteError("附加项不存在");
        return { ok: true };
      });
    },
  };
}

export const AssetService = createAssetService();
