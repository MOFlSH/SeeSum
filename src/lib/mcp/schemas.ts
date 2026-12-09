import { z } from "zod";

export const assetIdSchema = z.string().regex(/^[A-Za-z0-9_-]+$/).max(100);
const text = z.string().max(5000).nullable().optional();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式为 YYYY-MM-DD")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "日期无效").nullable().optional();

// Deliberately excludes subscription fields: subscription writes belong to SubscriptionService.
export const assetFieldsSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: text,
  price: z.number().finite().min(0).max(1e12).optional(),
  purchaseDate: date,
  purchaseChannel: text,
  orderNumber: text,
  serialNumber: text,
  warrantyExpireDate: date,
  notes: text,
  categoryId: assetIdSchema.nullable().optional(),
  locationId: assetIdSchema.nullable().optional(),
  tagIds: z.array(assetIdSchema).max(100).refine((ids) => new Set(ids).size === ids.length, "标签不能重复").optional(),
  status: z.enum(["ACTIVE", "SOLD", "RETIRED", "LOST"]).optional(),
  soldPrice: z.number().finite().min(0).max(1e12).nullable().optional(),
  soldDate: date,
  retiredDate: date,
  lostDate: date
}).strict();

export const createAssetSchema = z.object({
  fields: assetFieldsSchema.extend({ name: z.string().trim().min(1).max(200) }),
  dryRun: z.boolean().default(true).describe("默认预览；用户表达保存意图后使用 false 写入")
}).strict();
export const updateAssetSchema = z.object({
  assetId: assetIdSchema,
  expectedUpdatedAt: z.string().datetime().describe("从详情或预览获取的 updatedAt，防止覆盖并发编辑"),
  changes: assetFieldsSchema.refine((value) => Object.keys(value).length > 0, "请提供要修改的字段"),
  dryRun: z.boolean().default(true)
}).strict();
export const listAssetsSchema = z.object({
  search: z.string().max(200).optional(),
  status: z.enum(["ACTIVE", "SOLD", "RETIRED", "LOST"]).optional(),
  categoryId: assetIdSchema.optional(),
  locationId: assetIdSchema.optional(),
  offset: z.number().int().min(0).max(100000).default(0),
  limit: z.number().int().min(1).max(100).default(20)
}).strict();

export const listSubscriptionsSchema = z.object({
  search: z.string().max(200).optional(),
  subStatus: z.enum(["trialing", "active", "paused", "cancelled", "expired", "lifetime"]).optional(),
  offset: z.number().int().min(0).max(100000).default(0),
  limit: z.number().int().min(1).max(100).default(20)
}).strict();

export const imageUploadSchema = z.object({
  assetId: assetIdSchema,
  base64: z.string().max(14 * 1024 * 1024).optional().describe("图片的纯 base64 内容，不带 data: 前缀"),
  url: z.string().url().max(2048).optional().describe("公开 http(s) 图片 URL；不能传本地文件路径"),
  fileName: z.string().min(1).max(200).default("asset.png"),
  setAsCover: z.boolean().default(false),
  expectedUpdatedAt: z.string().datetime()
}).strict().refine((value) => Boolean(value.base64) !== Boolean(value.url), "base64 和 url 必须且只能提供一个");

export type AssetFields = z.infer<typeof assetFieldsSchema>;
