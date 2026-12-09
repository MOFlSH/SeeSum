import { gameCost, ownershipCost, type OwnershipCostInput } from "@/lib/games/cost";
import { normalizeAddOnAcquisition } from "@/lib/games/add-on-options";
import type {
  GameAddOnDTO,
  GameDTO,
  GameExternalLinkDTO,
  GameOwnershipDTO,
  GameRangeSummary,
  GameSummary,
  GameWishDTO,
  GameWishPriority
} from "@/lib/games/types";

/**
 * 领域映射：Prisma 行 -> DTO。
 * 输入类型保持与 Prisma 行结构一致（日期为 Date 或 ISO 字符串），
 * 输出 DTO 中的日期统一为 ISO 字符串，成本汇总使用 cost.ts 纯函数。
 */

type DateLike = Date | string | null;

function iso(value: DateLike): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export type MapperAddOn = {
  id: string;
  ownershipId: string;
  name: string;
  type: string | null;
  acquisitionType?: string | null;
  parentAddOnId?: string | null;
  accessStatus?: string | null;
  accessExpiresAt?: DateLike;
  refunds?: Array<{ id: string; addOnId: string; amountCny: number; refundedAt: DateLike; endsAccess: boolean; note?: string | null; deletedAt: DateLike }>;
  originalAmount: number | null;
  originalCurrency: string | null;
  paidAmountCny: number;
  purchaseDate: DateLike;
  purchaseChannel: string | null;
  orderNumber: string | null;
  includeInCost: boolean;
  description: string | null;
  attachment: string | null;
  deletedAt: DateLike;
  createdAt: DateLike;
  updatedAt: DateLike;
};

export type MapperOwnership = {
  id: string;
  gameId: string;
  editionName: string | null;
  platform: string;
  region: string | null;
  mediaFormat: "DIGITAL" | "CARTRIDGE" | "DISC";
  acquisitionType: "PURCHASED" | "FREE_CLAIM" | "GIFT" | "SUBSCRIPTION" | "BORROWED";
  ownershipStatus: "ACTIVE" | "SOLD" | "RETURNED" | "ACCESS_ENDED";
  store: string | null;
  purchaseChannel: string | null;
  orderNumber: string | null;
  originalPrice: number | null;
  originalCurrency: string | null;
  paidAmountCny: number | null;
  purchaseDate: DateLike;
  soldOriginalPrice: number | null;
  soldOriginalCurrency: string | null;
  soldAmountCny: number | null;
  soldDate: DateLike;
  soldChannel: string | null;
  wishTargetPriceSnapshot: number | null;
  wishTargetCurrencySnapshot: string | null;
  deletedAt: DateLike;
  createdAt: DateLike;
  updatedAt: DateLike;
  addOns?: MapperAddOn[];
};

export type MapperWish = {
  id: string;
  gameId: string;
  desiredPlatform: string | null;
  // Prisma 中此列仍是 String；DTO 出口会把未知值收敛到 MEDIUM。
  priority: string;
  targetPrice: number | null;
  targetCurrency: string | null;
  notes: string | null;
  createdAt: DateLike;
  updatedAt: DateLike;
};

export type MapperExternalLink = {
  id: string;
  source: string;
  externalId: string | null;
  url: string | null;
  lastSyncedAt: DateLike;
};

export type MapperGame = {
  id: string;
  title: string;
  originalTitle: string | null;
  sortTitle: string | null;
  description: string | null;
  coverImage: string | null;
  heroImage: string | null;
  externalCoverUrl: string | null;
  imageSyncedAt: DateLike;
  developer: string | null;
  publisher: string | null;
  releaseDate: DateLike;
  genres: string | null;
  playStatus: "BACKLOG" | "PLAYING" | "FINISHED" | "COMPLETED" | "PAUSED" | "DROPPED" | "ARCHIVED";
  rating: number | null;
  notes: string | null;
  deletedAt: DateLike;
  createdAt: DateLike;
  updatedAt: DateLike;
};

function normalizeWishPriority(value: string): GameWishPriority {
  return value === "HIGH" || value === "MEDIUM" || value === "LOW" ? value : "MEDIUM";
}

export function toGameAddOnDTO(row: MapperAddOn): GameAddOnDTO {
  return {
    id: row.id,
    ownershipId: row.ownershipId,
    name: row.name,
    type: row.type,
    acquisitionType: normalizeAddOnAcquisition(row.acquisitionType),
    parentAddOnId: row.parentAddOnId ?? null,
    accessStatus: row.accessStatus === "AVAILABLE" || row.accessStatus === "ENDED" ? row.accessStatus : null,
    accessExpiresAt: iso(row.accessExpiresAt ?? null),
    refunds: (row.refunds ?? []).map((refund) => ({ ...refund, note: refund.note ?? null, refundedAt: iso(refund.refundedAt) ?? "", deletedAt: iso(refund.deletedAt) })),
    originalAmount: row.originalAmount,
    originalCurrency: row.originalCurrency,
    paidAmountCny: row.paidAmountCny,
    purchaseDate: iso(row.purchaseDate),
    purchaseChannel: row.purchaseChannel,
    orderNumber: row.orderNumber,
    includeInCost: row.includeInCost,
    description: row.description,
    attachment: row.attachment,
    deletedAt: iso(row.deletedAt),
    createdAt: iso(row.createdAt) ?? "",
    updatedAt: iso(row.updatedAt) ?? ""
  };
}

export function toGameWishDTO(row: MapperWish): GameWishDTO {
  return {
    id: row.id,
    gameId: row.gameId,
    desiredPlatform: row.desiredPlatform,
    priority: normalizeWishPriority(row.priority),
    targetPrice: row.targetPrice,
    targetCurrency: row.targetCurrency,
    notes: row.notes,
    createdAt: iso(row.createdAt) ?? "",
    updatedAt: iso(row.updatedAt) ?? ""
  };
}

export function toGameExternalLinkDTO(row: MapperExternalLink): GameExternalLinkDTO {
  return {
    id: row.id,
    source: row.source,
    externalId: row.externalId,
    url: row.url,
    lastSyncedAt: iso(row.lastSyncedAt)
  };
}

function toCostInput(row: MapperOwnership, addOns: MapperAddOn[]): OwnershipCostInput {
  return {
    acquisitionType: row.acquisitionType,
    ownershipStatus: row.ownershipStatus,
    paidAmountCny: row.paidAmountCny,
    soldAmountCny: row.soldAmountCny,
    purchaseDate: row.purchaseDate,
    createdAt: iso(row.createdAt) ?? "",
    deletedAt: row.deletedAt,
    addOns: addOns.map((item) => ({
      paidAmountCny: item.paidAmountCny,
      includeInCost: item.includeInCost,
      deletedAt: item.deletedAt,
      refunds: item.refunds?.map((refund) => ({ amountCny: refund.amountCny, refundedAt: refund.refundedAt ?? undefined, deletedAt: refund.deletedAt }))
    }))
  };
}

export function toGameOwnershipDTO(row: MapperOwnership, addOns: MapperAddOn[]): GameOwnershipDTO {
  const cost = ownershipCost(toCostInput(row, addOns));
  return {
    id: row.id,
    gameId: row.gameId,
    editionName: row.editionName,
    platform: row.platform,
    region: row.region,
    mediaFormat: row.mediaFormat,
    acquisitionType: row.acquisitionType,
    ownershipStatus: row.ownershipStatus,
    store: row.store,
    purchaseChannel: row.purchaseChannel,
    orderNumber: row.orderNumber,
    originalPrice: row.originalPrice,
    originalCurrency: row.originalCurrency,
    paidAmountCny: row.paidAmountCny,
    purchaseDate: iso(row.purchaseDate),
    soldOriginalPrice: row.soldOriginalPrice,
    soldOriginalCurrency: row.soldOriginalCurrency,
    soldAmountCny: row.soldAmountCny,
    soldDate: iso(row.soldDate),
    soldChannel: row.soldChannel,
    wishTargetPriceSnapshot: row.wishTargetPriceSnapshot,
    wishTargetCurrencySnapshot: row.wishTargetCurrencySnapshot,
    addOns: addOns.map(toGameAddOnDTO),
    cost: { invested: cost.invested, recovered: cost.recovered, realCost: cost.realCost },
    deletedAt: iso(row.deletedAt),
    createdAt: iso(row.createdAt) ?? "",
    updatedAt: iso(row.updatedAt) ?? ""
  };
}

export function toGameDTO(
  game: MapperGame,
  ownerships: MapperOwnership[],
  wish: MapperWish | null,
  externalLinks: MapperExternalLink[],
  rangeOwnerships?: MapperOwnership[]
): GameDTO {
  const summary = summarizeOwnershipRange(ownerships);

  return {
    id: game.id,
    title: game.title,
    originalTitle: game.originalTitle,
    sortTitle: game.sortTitle,
    description: game.description,
    coverImage: game.coverImage,
    heroImage: game.heroImage,
    externalCoverUrl: game.externalCoverUrl,
    imageSyncedAt: iso(game.imageSyncedAt),
    developer: game.developer,
    publisher: game.publisher,
    releaseDate: iso(game.releaseDate),
    genres: game.genres,
    playStatus: game.playStatus,
    rating: game.rating,
    notes: game.notes,
    ownerships: ownerships.map((o) => toGameOwnershipDTO(o, o.addOns ?? [])),
    wish: wish ? toGameWishDTO(wish) : null,
    externalLinks: externalLinks.map(toGameExternalLinkDTO),
    summary: {
      activeOwnershipCount: summary.activeOwnershipCount,
      allOwnershipCount: summary.allOwnershipCount,
      currentInvested: summary.currentInvested,
      totalInvested: summary.totalInvested,
      recovered: summary.recovered,
      realCost: summary.realCost,
      platforms: summary.platforms
    },
    ...(rangeOwnerships ? { rangeSummary: summarizeOwnershipRange(rangeOwnerships) } : {}),
    deletedAt: iso(game.deletedAt),
    createdAt: iso(game.createdAt) ?? "",
    updatedAt: iso(game.updatedAt) ?? ""
  };
}

/**
 * 按一组持有版本计算摘要，忽略软删除版本。
 * 列表分类/平台筛选时用它生成 rangeSummary，与卡片金额、版本数和排序共用同一范围。
 */
export function summarizeOwnershipRange(ownerships: MapperOwnership[]): GameRangeSummary {
  const nonDeleted = ownerships.filter((ownership) => !ownership.deletedAt);
  const active = nonDeleted.filter((ownership) => ownership.ownershipStatus === "ACTIVE");
  const cost = gameCost(nonDeleted.map((o) => toCostInput(o, o.addOns ?? [])));
  const latestPurchaseDate = nonDeleted.reduce<string | null>((latest, ownership) => {
    const value = iso(ownership.purchaseDate);
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, null);

  return {
    activeOwnershipCount: active.length,
    allOwnershipCount: nonDeleted.length,
    currentInvested: round2(
      active.reduce(
        (sum, ownership) => sum + ownershipCost(toCostInput(ownership, ownership.addOns ?? [])).invested,
        0
      )
    ),
    totalInvested: cost.invested,
    recovered: cost.recovered,
    realCost: cost.realCost,
    platforms: [...new Set(active.map((ownership) => ownership.platform))].sort((a, b) => a.localeCompare(b)),
    latestPurchaseDate,
    ownershipIds: nonDeleted.map((ownership) => ownership.id)
  };
}

/** 全量摘要只暴露 GameDTO.summary 的字段。 */
export function summarizeOwnerships(ownerships: MapperOwnership[]): GameSummary {
  const range = summarizeOwnershipRange(ownerships);
  return {
    activeOwnershipCount: range.activeOwnershipCount,
    allOwnershipCount: range.allOwnershipCount,
    currentInvested: range.currentInvested,
    totalInvested: range.totalInvested,
    recovered: range.recovered,
    realCost: range.realCost,
    platforms: range.platforms
  };
}
