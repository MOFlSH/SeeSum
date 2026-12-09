import type { GameAddOnAcquisitionType } from "@/lib/games/add-on-options";

// ===== 游戏领域稳定契约 =====
// 本文件定义页面与 API 之间传递的 DTO 与枚举联合类型。
// 旧 src/lib/types.ts 中的游戏类型保留至 Task 15，迁移完成后再删除。

export type GamePlayStatus =
  | "BACKLOG"
  | "PLAYING"
  | "FINISHED"
  | "COMPLETED"
  | "PAUSED"
  | "DROPPED"
  | "ARCHIVED";

export type GameOwnershipStatus = "ACTIVE" | "SOLD" | "RETURNED" | "ACCESS_ENDED";

export type GameAcquisitionType = "PURCHASED" | "FREE_CLAIM" | "GIFT" | "SUBSCRIPTION" | "BORROWED";

export type GameMediaFormat = "DIGITAL" | "CARTRIDGE" | "DISC";

export type GameWishPriority = "HIGH" | "MEDIUM" | "LOW";

/** 游戏分类由持有版本平台派生，不写入游戏档案。 */
export type GamePlatformCategory = "console" | "pc";

/** 表单与筛选中的平台分组；other 表示旧平台或无法识别的自定义平台。 */
export type GamePlatformGroup = GamePlatformCategory | "other";

export type { GameAddOnAcquisitionType } from "@/lib/games/add-on-options";

export type GameAddOnRefundDTO = {
  id: string;
  addOnId: string;
  amountCny: number;
  refundedAt: string;
  endsAccess: boolean;
  note: string | null;
  deletedAt: string | null;
};

export type GameAddOnDTO = {
  id: string;
  ownershipId: string;
  name: string;
  type: string | null;
  acquisitionType: GameAddOnAcquisitionType | null;
  parentAddOnId: string | null;
  accessStatus: "AVAILABLE" | "ENDED" | null;
  accessExpiresAt: string | null;
  refunds: GameAddOnRefundDTO[];
  originalAmount: number | null;
  originalCurrency: string | null;
  paidAmountCny: number;
  purchaseDate: string | null;
  purchaseChannel: string | null;
  orderNumber: string | null;
  includeInCost: boolean;
  description: string | null;
  attachment: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GameWishDTO = {
  id: string;
  gameId: string;
  desiredPlatform: string | null;
  priority: GameWishPriority;
  targetPrice: number | null;
  targetCurrency: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GameExternalLinkDTO = {
  id: string;
  source: string;
  externalId: string | null;
  url: string | null;
  lastSyncedAt: string | null;
};

export type GameOwnershipDTO = {
  id: string;
  gameId: string;
  editionName: string | null;
  platform: string;
  region: string | null;
  mediaFormat: GameMediaFormat;
  acquisitionType: GameAcquisitionType;
  ownershipStatus: GameOwnershipStatus;
  store: string | null;
  purchaseChannel: string | null;
  orderNumber: string | null;
  originalPrice: number | null;
  originalCurrency: string | null;
  paidAmountCny: number | null;
  purchaseDate: string | null;
  soldOriginalPrice: number | null;
  soldOriginalCurrency: string | null;
  soldAmountCny: number | null;
  soldDate: string | null;
  soldChannel: string | null;
  wishTargetPriceSnapshot: number | null;
  wishTargetCurrencySnapshot: string | null;
  addOns: GameAddOnDTO[];
  cost: { invested: number; recovered: number; realCost: number };
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GameSummary = {
  activeOwnershipCount: number;
  allOwnershipCount: number;
  currentInvested: number;
  totalInvested: number;
  recovered: number;
  realCost: number;
  platforms: string[];
};

/**
 * 列表范围摘要：只统计与当前分类/平台等持有版本条件匹配的版本。
 * 与 GameDTO.summary 的全量口径分开，避免详情页误读为部分版本。
 */
export type GameRangeSummary = GameSummary & {
  latestPurchaseDate: string | null;
  ownershipIds: string[];
};

export type GameDTO = {
  id: string;
  title: string;
  originalTitle: string | null;
  sortTitle: string | null;
  description: string | null;
  coverImage: string | null;
  heroImage: string | null;
  externalCoverUrl: string | null;
  imageSyncedAt: string | null;
  developer: string | null;
  publisher: string | null;
  releaseDate: string | null;
  genres: string | null;
  playStatus: GamePlayStatus;
  rating: number | null;
  notes: string | null;
  ownerships: GameOwnershipDTO[];
  wish: GameWishDTO | null;
  externalLinks: GameExternalLinkDTO[];
  summary: GameSummary;
  /** 仅列表接口在存在版本范围条件时返回。 */
  rangeSummary?: GameRangeSummary;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
