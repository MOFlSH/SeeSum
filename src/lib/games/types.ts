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

export type GameAddOnDTO = {
  id: string;
  ownershipId: string;
  name: string;
  type: string | null;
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
  summary: {
    activeOwnershipCount: number;
    allOwnershipCount: number;
    currentInvested: number;
    totalInvested: number;
    recovered: number;
    realCost: number;
    platforms: string[];
  };
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
