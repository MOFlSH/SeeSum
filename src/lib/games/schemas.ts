import { z } from "zod";
import {
  GAME_ACQUISITION_TYPES,
  GAME_MEDIA_FORMATS,
  GAME_PLAY_STATUSES,
  GAME_WISH_PRIORITIES
} from "@/lib/games/options";
import type {
  GameAcquisitionType,
  GameMediaFormat,
  GameOwnershipStatus
} from "@/lib/games/types";

// ===== 通用字段 =====

const dateInputSchema = z.union([z.string().min(1), z.date()]);
const nullableMoney = z.number().nonnegative().nullable().optional();
const nullableCurrency = z
  .string()
  .trim()
  .length(3)
  .transform((value) => value.toUpperCase())
  .nullable()
  .optional();

/** 评分：1.0–10.0，步进 0.5，可空 */
export const ratingSchema = z
  .number()
  .min(1)
  .max(10)
  .refine((value) => Number.isInteger(value * 2), "评分必须以 0.5 递增");

function addCurrencyPairIssue(ctx: z.RefinementCtx, path: string[], message: string) {
  ctx.addIssue({ code: "custom", path, message });
}

// ===== 游戏档案 =====

export const createGameSchema = z.object({
  title: z.string().trim().min(1, "游戏名称不能为空").max(200),
  originalTitle: z.string().trim().max(200).nullable().optional(),
  sortTitle: z.string().trim().max(200).nullable().optional(),
  description: z.string().max(5000).nullable().optional(),
  coverImage: z.string().max(500).nullable().optional(),
  heroImage: z.string().max(500).nullable().optional(),
  externalCoverUrl: z.string().max(1000).nullable().optional(),
  imageSyncedAt: dateInputSchema.nullable().optional(),
  developer: z.string().trim().max(200).nullable().optional(),
  publisher: z.string().trim().max(200).nullable().optional(),
  releaseDate: dateInputSchema.nullable().optional(),
  genres: z.string().max(500).nullable().optional(),
  playStatus: z.enum(GAME_PLAY_STATUSES).default("BACKLOG"),
  rating: ratingSchema.nullable().optional(),
  notes: z.string().max(5000).nullable().optional()
});

export const updateGameSchema = createGameSchema.partial();

// ===== 持有版本 =====

const ownershipBaseSchema = z.object({
  editionName: z.string().trim().max(100).nullable().optional(),
  platform: z.string().trim().min(1, "平台不能为空").max(100),
  region: z.string().trim().max(20).nullable().optional(),
  mediaFormat: z.enum(GAME_MEDIA_FORMATS),
  acquisitionType: z.enum(GAME_ACQUISITION_TYPES),
  store: z.string().trim().max(100).nullable().optional(),
  purchaseChannel: z.string().trim().max(100).nullable().optional(),
  orderNumber: z.string().trim().max(100).nullable().optional(),
  originalPrice: nullableMoney,
  originalCurrency: nullableCurrency,
  paidAmountCny: z.number().nonnegative().nullable().optional(),
  purchaseDate: dateInputSchema.nullable().optional()
});

function ownershipRefine(
  value: {
    acquisitionType?: string;
    paidAmountCny?: number | null;
    originalPrice?: number | null;
    originalCurrency?: string | null;
  },
  ctx: z.RefinementCtx
) {
  if (value.acquisitionType === "PURCHASED" && value.paidAmountCny == null) {
    ctx.addIssue({
      code: "custom",
      path: ["paidAmountCny"],
      message: "付费购入必须填写人民币实际支付金额"
    });
  }
  if ((value.originalPrice == null) !== (value.originalCurrency == null)) {
    addCurrencyPairIssue(ctx, ["originalPrice"], "原币金额与币种必须同时填写");
  }
}

export const createOwnershipSchema = ownershipBaseSchema.superRefine(ownershipRefine);

export const updateOwnershipSchema = ownershipBaseSchema.partial().superRefine(ownershipRefine);

export const sellOwnershipSchema = z
  .object({
    soldOriginalPrice: nullableMoney,
    soldOriginalCurrency: nullableCurrency,
    soldAmountCny: z.number().nonnegative().nullable().optional(),
    soldDate: dateInputSchema.nullable().optional(),
    soldChannel: z.string().trim().max(100).nullable().optional()
  })
  .superRefine((value, ctx) => {
    if ((value.soldOriginalPrice == null) !== (value.soldOriginalCurrency == null)) {
      addCurrencyPairIssue(ctx, ["soldOriginalPrice"], "卖出原币金额与币种必须同时填写");
    }
  });

// ===== 愿望单 =====

const wishBaseSchema = z.object({
  desiredPlatform: z.string().trim().max(100).nullable().optional(),
  priority: z.enum(GAME_WISH_PRIORITIES).default("MEDIUM"),
  targetPrice: nullableMoney,
  targetCurrency: nullableCurrency,
  notes: z.string().max(2000).nullable().optional()
});

function wishRefine(
  value: { targetPrice?: number | null; targetCurrency?: string | null },
  ctx: z.RefinementCtx
) {
  if ((value.targetPrice == null) !== (value.targetCurrency == null)) {
    addCurrencyPairIssue(ctx, ["targetPrice"], "目标价格与币种必须同时填写");
  }
}

export const createWishSchema = wishBaseSchema.superRefine(wishRefine);

export const updateWishSchema = wishBaseSchema.partial().superRefine(wishRefine);

// ===== 追加消费 =====

export const GAME_ADD_ON_TYPES = [
  "DLC",
  "SeasonPass",
  "Expansion",
  "Upgrade",
  "InGamePurchase",
  "PhysicalBonus",
  "Other"
] as const;

const addOnBaseSchema = z.object({
  name: z.string().trim().min(1, "追加消费名称不能为空").max(200),
  type: z.enum(GAME_ADD_ON_TYPES).nullable().optional(),
  originalAmount: nullableMoney,
  originalCurrency: nullableCurrency,
  paidAmountCny: z.number().nonnegative("金额必须大于等于 0"),
  purchaseDate: dateInputSchema.nullable().optional(),
  purchaseChannel: z.string().trim().max(100).nullable().optional(),
  orderNumber: z.string().trim().max(100).nullable().optional(),
  includeInCost: z.boolean().default(true),
  description: z.string().max(5000).nullable().optional(),
  attachment: z.string().max(500).nullable().optional()
});

function addOnRefine(
  value: { originalAmount?: number | null; originalCurrency?: string | null },
  ctx: z.RefinementCtx
) {
  if ((value.originalAmount == null) !== (value.originalCurrency == null)) {
    addCurrencyPairIssue(ctx, ["originalAmount"], "原币金额与币种必须同时填写");
  }
}

export const createAddOnSchema = addOnBaseSchema.superRefine(addOnRefine);

export const updateAddOnSchema = addOnBaseSchema.partial().superRefine(addOnRefine);

// ===== 持有版本动作校验 =====

export type OwnershipAction = "sell" | "return" | "end_access";

export type OwnershipActionInput = {
  acquisitionType: GameAcquisitionType;
  mediaFormat: GameMediaFormat;
  ownershipStatus: GameOwnershipStatus;
};

export type OwnershipActionResult = { ok: true } | { ok: false; code: string };

/**
 * 持有版本生命周期动作的状态前置校验（PRD 7.3）：
 * - 卖出：仅 PURCHASED + CARTRIDGE/DISC + ACTIVE
 * - 归还：仅 BORROWED + ACTIVE
 * - 结束访问权：仅 SUBSCRIPTION + ACTIVE
 */
export function validateOwnershipAction(
  input: OwnershipActionInput,
  action: OwnershipAction
): OwnershipActionResult {
  if (input.ownershipStatus !== "ACTIVE") {
    return { ok: false, code: "OWNERSHIP_NOT_ACTIVE" };
  }
  switch (action) {
    case "sell":
      if (input.acquisitionType !== "PURCHASED") return { ok: false, code: "OWNERSHIP_NOT_SELLABLE" };
      if (input.mediaFormat === "DIGITAL") return { ok: false, code: "OWNERSHIP_NOT_SELLABLE" };
      return { ok: true };
    case "return":
      if (input.acquisitionType !== "BORROWED") return { ok: false, code: "OWNERSHIP_NOT_RETURNABLE" };
      return { ok: true };
    case "end_access":
      if (input.acquisitionType !== "SUBSCRIPTION") {
        return { ok: false, code: "OWNERSHIP_ACCESS_NOT_ENDABLE" };
      }
      return { ok: true };
    default:
      return { ok: false, code: "UNKNOWN_ACTION" };
  }
}
