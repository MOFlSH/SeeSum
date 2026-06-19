import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import { parseDate } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import type { Game, GameAddOn, GameExternalLink, GameMediaFormat, GameStatus } from "@/lib/types";

/** 将 string | Date | null | undefined 统一转为 Date | null */
function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  return parseDate(value);
}

// ===== Zod 校验 =====

export const gameStatusSchema = z.enum([
  "WISHLIST",
  "BACKLOG",
  "PLAYING",
  "FINISHED",
  "COMPLETED",
  "PAUSED",
  "DROPPED",
  "ARCHIVED",
  "SOLD"
]);

export const gameMediaFormatSchema = z.enum([
  "Digital",
  "Cartridge",
  "Disc",
  "SubscriptionIncluded",
  "Borrowed",
  "Gift"
]);

export const worthKeepingSchema = z.enum(["keep", "observe", "archive"]);

export const gameAddOnTypeSchema = z.enum([
  "DLC",
  "SeasonPass",
  "Expansion",
  "Upgrade",
  "InGamePurchase",
  "PhysicalBonus",
  "Other"
]);

// 实体载体（卡带 / 光盘）支持卖出
const PHYSICAL_MEDIA: GameMediaFormat[] = ["Cartridge", "Disc"];

// 主机平台必须明确载体
const CONSOLE_PLATFORMS = new Set(["Switch", "PS5", "PS4", "Xbox"]);

export const createGameInputSchema = z.object({
  title: z.string().min(1),
  originalTitle: z.string().nullable().optional(),
  sortTitle: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  coverImage: z.string().nullable().optional(),
  heroImage: z.string().nullable().optional(),
  externalCoverUrl: z.string().nullable().optional(),
  imageSyncedAt: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  platform: z.string().min(1),
  store: z.string().nullable().optional(),
  mediaFormat: gameMediaFormatSchema.default("Digital"),
  status: gameStatusSchema.default("BACKLOG"),
  price: z.number().nonnegative().default(0),
  currency: z.string().default("CNY"),
  purchaseDate: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  purchaseChannel: z.string().nullable().optional(),
  orderNumber: z.string().nullable().optional(),
  region: z.string().nullable().optional(),
  soldDate: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  soldPrice: z.number().nonnegative().nullable().optional(),
  soldChannel: z.string().nullable().optional(),
  developer: z.string().nullable().optional(),
  publisher: z.string().nullable().optional(),
  releaseDate: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  genres: z.string().nullable().optional(),
  playtimeMinutes: z.number().int().nonnegative().default(0),
  startedAt: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  finishedAt: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  lastPlayedAt: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  worthKeeping: worthKeepingSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
  externalLinks: z
    .array(
      z.object({
        source: z.string().min(1),
        externalId: z.string().nullable().optional(),
        url: z.string().nullable().optional(),
        rawSnapshot: z.string().nullable().optional()
      })
    )
    .optional()
});

export const updateGameInputSchema = createGameInputSchema.partial();

export const createGameAddOnInputSchema = z.object({
  name: z.string().min(1),
  type: gameAddOnTypeSchema.nullable().optional(),
  amount: z.number().nonnegative().default(0),
  purchaseDate: z.union([z.string(), z.instanceof(Date)]).nullable().optional(),
  purchaseChannel: z.string().nullable().optional(),
  orderNumber: z.string().nullable().optional(),
  includeInCost: z.boolean().default(true),
  description: z.string().nullable().optional(),
  attachment: z.string().nullable().optional()
});

export const updateGameAddOnInputSchema = createGameAddOnInputSchema.partial();

// ===== 校验规则 =====

/**
 * 主机平台（Switch / PS5 / PS4 / Xbox）必须明确载体为数字版、卡带或光盘
 */
export function validateMediaFormatForPlatform(platform: string, mediaFormat: GameMediaFormat): string | null {
  if (CONSOLE_PLATFORMS.has(platform)) {
    if (!["Digital", "Cartridge", "Disc"].includes(mediaFormat)) {
      return `${platform} 平台必须选择数字版、卡带或光盘`;
    }
  }
  return null;
}

/**
 * 只有实体载体（卡带 / 光盘）支持卖出
 */
export function canSellGame(mediaFormat: GameMediaFormat) {
  return PHYSICAL_MEDIA.includes(mediaFormat);
}

/**
 * 卖出时状态切换为 SOLD，并校验实体载体
 */
export function validateSellGame(mediaFormat: GameMediaFormat): string | null {
  if (!canSellGame(mediaFormat)) {
    return "只有卡带或光盘游戏可以卖出";
  }
  return null;
}

// ===== DTO 映射 =====

function toISO(value?: Date | string | null) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function mapGameAddOnToDTO(addOn: any): GameAddOn {
  return {
    id: addOn.id,
    gameId: addOn.gameId,
    name: addOn.name,
    type: addOn.type,
    amount: addOn.amount,
    purchaseDate: toISO(addOn.purchaseDate),
    purchaseChannel: addOn.purchaseChannel,
    orderNumber: addOn.orderNumber,
    includeInCost: addOn.includeInCost,
    description: addOn.description,
    attachment: addOn.attachment,
    createdAt: toISO(addOn.createdAt) ?? undefined,
    updatedAt: toISO(addOn.updatedAt) ?? null
  };
}

export function mapGameExternalLinkToDTO(link: any): GameExternalLink {
  return {
    id: link.id,
    gameId: link.gameId,
    source: link.source,
    externalId: link.externalId,
    url: link.url,
    lastSyncedAt: toISO(link.lastSyncedAt),
    rawSnapshot: link.rawSnapshot,
    createdAt: toISO(link.createdAt) ?? new Date().toISOString(),
    updatedAt: toISO(link.updatedAt) ?? new Date().toISOString()
  };
}

export function mapGameToDTO(game: any): Game {
  return {
    id: game.id,
    title: game.title,
    originalTitle: game.originalTitle,
    sortTitle: game.sortTitle,
    description: game.description,
    coverImage: game.coverImage,
    heroImage: game.heroImage,
    externalCoverUrl: game.externalCoverUrl,
    imageSyncedAt: toISO(game.imageSyncedAt),
    platform: game.platform,
    store: game.store,
    mediaFormat: game.mediaFormat as GameMediaFormat,
    status: game.status as GameStatus,
    price: game.price,
    currency: game.currency ?? "CNY",
    purchaseDate: toISO(game.purchaseDate),
    purchaseChannel: game.purchaseChannel,
    orderNumber: game.orderNumber,
    region: game.region,
    soldDate: toISO(game.soldDate),
    soldPrice: game.soldPrice,
    soldChannel: game.soldChannel,
    developer: game.developer,
    publisher: game.publisher,
    releaseDate: toISO(game.releaseDate),
    genres: game.genres,
    playtimeMinutes: game.playtimeMinutes ?? 0,
    startedAt: toISO(game.startedAt),
    finishedAt: toISO(game.finishedAt),
    lastPlayedAt: toISO(game.lastPlayedAt),
    rating: game.rating,
    worthKeeping: game.worthKeeping,
    notes: game.notes,
    deletedAt: toISO(game.deletedAt),
    createdAt: toISO(game.createdAt) ?? new Date().toISOString(),
    updatedAt: toISO(game.updatedAt) ?? new Date().toISOString(),
    addOns: (game.addOns ?? []).map(mapGameAddOnToDTO),
    externalLinks: (game.externalLinks ?? []).map(mapGameExternalLinkToDTO)
  };
}

// ===== 列表查询轻量字段 =====

const gameListSelect = {
  id: true,
  title: true,
  originalTitle: true,
  sortTitle: true,
  description: true,
  coverImage: true,
  externalCoverUrl: true,
  imageSyncedAt: true,
  platform: true,
  store: true,
  mediaFormat: true,
  status: true,
  price: true,
  currency: true,
  purchaseDate: true,
  purchaseChannel: true,
  region: true,
  soldDate: true,
  soldPrice: true,
  soldChannel: true,
  developer: true,
  publisher: true,
  releaseDate: true,
  genres: true,
  playtimeMinutes: true,
  lastPlayedAt: true,
  rating: true,
  worthKeeping: true,
  createdAt: true,
  updatedAt: true,
  addOns: {
    select: { id: true, amount: true, includeInCost: true },
    orderBy: { createdAt: "desc" as const }
  }
} satisfies Prisma.GameSelect;

const gameDetailInclude = {
  addOns: { orderBy: { createdAt: "desc" as const } },
  externalLinks: { orderBy: { createdAt: "asc" as const } }
};

// ===== Service =====

export const GameService = {
  /**
   * 列表查询：仅返回未删除游戏，轻量字段
   */
  async list(options?: {
    search?: string;
    platform?: string;
    status?: string;
    mediaFormat?: string;
    region?: string;
    store?: string;
    deleted?: boolean;
  }) {
    const where: any = {
      deletedAt: options?.deleted ? { not: null } : null
    };
    if (options?.search) where.title = { contains: options.search };
    if (options?.platform) where.platform = options.platform;
    if (options?.status) where.status = options.status;
    if (options?.mediaFormat) where.mediaFormat = options.mediaFormat;
    if (options?.region) where.region = options.region;
    if (options?.store) where.store = options.store;

    const games = await prisma.game.findMany({
      where,
      select: gameListSelect,
      orderBy: { updatedAt: "desc" }
    });
    return games.map(mapGameToDTO);
  },

  /**
   * 详情查询：包含 addOns 和 externalLinks
   */
  async getById(id: string): Promise<Game | null> {
    const game = await prisma.game.findFirst({
      where: { id, deletedAt: null },
      include: gameDetailInclude
    });
    if (!game) return null;
    return mapGameToDTO(game);
  },

  /**
   * 新增游戏
   */
  async create(input: any): Promise<Game> {
    const parsed = createGameInputSchema.parse(input);

    // 校验主机平台必须明确载体
    const mediaError = validateMediaFormatForPlatform(parsed.platform, parsed.mediaFormat);
    if (mediaError) throw new Error(mediaError);

    // 卖出状态校验
    if (parsed.status === "SOLD") {
      const sellError = validateSellGame(parsed.mediaFormat);
      if (sellError) throw new Error(sellError);
    }

    const game = await prisma.$transaction(async (tx) => {
      return tx.game.create({
        data: {
          title: parsed.title,
          originalTitle: parsed.originalTitle ?? null,
          sortTitle: parsed.sortTitle ?? null,
          description: parsed.description ?? null,
          coverImage: parsed.coverImage ?? null,
          heroImage: parsed.heroImage ?? null,
          externalCoverUrl: parsed.externalCoverUrl ?? null,
          imageSyncedAt: toDate(parsed.imageSyncedAt),
          platform: parsed.platform,
          store: parsed.store ?? null,
          mediaFormat: parsed.mediaFormat,
          status: parsed.status,
          price: parsed.price,
          currency: parsed.currency,
          purchaseDate: toDate(parsed.purchaseDate),
          purchaseChannel: parsed.purchaseChannel ?? null,
          orderNumber: parsed.orderNumber ?? null,
          region: parsed.region ?? null,
          soldDate: toDate(parsed.soldDate),
          soldPrice: parsed.soldPrice ?? null,
          soldChannel: parsed.soldChannel ?? null,
          developer: parsed.developer ?? null,
          publisher: parsed.publisher ?? null,
          releaseDate: toDate(parsed.releaseDate),
          genres: parsed.genres ?? null,
          playtimeMinutes: parsed.playtimeMinutes,
          startedAt: toDate(parsed.startedAt),
          finishedAt: toDate(parsed.finishedAt),
          lastPlayedAt: toDate(parsed.lastPlayedAt),
          rating: parsed.rating ?? null,
          worthKeeping: parsed.worthKeeping ?? null,
          notes: parsed.notes ?? null,
          externalLinks: parsed.externalLinks && parsed.externalLinks.length > 0
            ? {
                create: parsed.externalLinks.map((link) => ({
                  source: link.source,
                  externalId: link.externalId ?? null,
                  url: link.url ?? null,
                  rawSnapshot: link.rawSnapshot ?? null,
                  lastSyncedAt: new Date()
                }))
              }
            : undefined
        },
        include: gameDetailInclude
      });
    });
    return mapGameToDTO(game);
  },

  /**
   * 更新游戏
   */
  async update(id: string, input: any): Promise<Game> {
    const parsed = updateGameInputSchema.parse(input);

    if (parsed.platform && parsed.mediaFormat) {
      const mediaError = validateMediaFormatForPlatform(parsed.platform, parsed.mediaFormat);
      if (mediaError) throw new Error(mediaError);
    }

    if (parsed.status === "SOLD" && parsed.mediaFormat) {
      const sellError = validateSellGame(parsed.mediaFormat);
      if (sellError) throw new Error(sellError);
    }

    const updateData: any = {};
    if (parsed.title !== undefined) updateData.title = parsed.title;
    if (parsed.originalTitle !== undefined) updateData.originalTitle = parsed.originalTitle ?? null;
    if (parsed.sortTitle !== undefined) updateData.sortTitle = parsed.sortTitle ?? null;
    if (parsed.description !== undefined) updateData.description = parsed.description ?? null;
    if (parsed.coverImage !== undefined) updateData.coverImage = parsed.coverImage ?? null;
    if (parsed.heroImage !== undefined) updateData.heroImage = parsed.heroImage ?? null;
    if (parsed.externalCoverUrl !== undefined) updateData.externalCoverUrl = parsed.externalCoverUrl ?? null;
    if (parsed.imageSyncedAt !== undefined) updateData.imageSyncedAt = toDate(parsed.imageSyncedAt);
    if (parsed.platform !== undefined) updateData.platform = parsed.platform;
    if (parsed.store !== undefined) updateData.store = parsed.store ?? null;
    if (parsed.mediaFormat !== undefined) updateData.mediaFormat = parsed.mediaFormat;
    if (parsed.status !== undefined) updateData.status = parsed.status;
    if (parsed.price !== undefined) updateData.price = parsed.price;
    if (parsed.currency !== undefined) updateData.currency = parsed.currency;
    if (parsed.purchaseDate !== undefined) updateData.purchaseDate = toDate(parsed.purchaseDate);
    if (parsed.purchaseChannel !== undefined) updateData.purchaseChannel = parsed.purchaseChannel ?? null;
    if (parsed.orderNumber !== undefined) updateData.orderNumber = parsed.orderNumber ?? null;
    if (parsed.region !== undefined) updateData.region = parsed.region ?? null;
    if (parsed.soldDate !== undefined) updateData.soldDate = toDate(parsed.soldDate);
    if (parsed.soldPrice !== undefined) updateData.soldPrice = parsed.soldPrice ?? null;
    if (parsed.soldChannel !== undefined) updateData.soldChannel = parsed.soldChannel ?? null;
    if (parsed.developer !== undefined) updateData.developer = parsed.developer ?? null;
    if (parsed.publisher !== undefined) updateData.publisher = parsed.publisher ?? null;
    if (parsed.releaseDate !== undefined) updateData.releaseDate = toDate(parsed.releaseDate);
    if (parsed.genres !== undefined) updateData.genres = parsed.genres ?? null;
    if (parsed.playtimeMinutes !== undefined) updateData.playtimeMinutes = parsed.playtimeMinutes;
    if (parsed.startedAt !== undefined) updateData.startedAt = toDate(parsed.startedAt);
    if (parsed.finishedAt !== undefined) updateData.finishedAt = toDate(parsed.finishedAt);
    if (parsed.lastPlayedAt !== undefined) updateData.lastPlayedAt = toDate(parsed.lastPlayedAt);
    if (parsed.rating !== undefined) updateData.rating = parsed.rating ?? null;
    if (parsed.worthKeeping !== undefined) updateData.worthKeeping = parsed.worthKeeping ?? null;
    if (parsed.notes !== undefined) updateData.notes = parsed.notes ?? null;

    const game = await prisma.$transaction(async (tx) => {
      const existing = await tx.game.findFirst({
        where: { id, deletedAt: null },
        select: { id: true, mediaFormat: true, status: true }
      });
      if (!existing) throw new Error("GAME_NOT_FOUND");

      // 合并校验：使用现有值兜底
      const effectiveMediaFormat = parsed.mediaFormat ?? existing.mediaFormat;
      const effectiveStatus = parsed.status ?? existing.status;
      if (effectiveStatus === "SOLD") {
        const sellError = validateSellGame(effectiveMediaFormat as GameMediaFormat);
        if (sellError) throw new Error(sellError);
      }

      return tx.game.update({
        where: { id },
        data: updateData,
        include: gameDetailInclude
      });
    });
    return mapGameToDTO(game);
  },

  /**
   * 软删除（移至回收站）
   */
  async softDelete(id: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.game.findFirst({
        where: { id, deletedAt: null },
        select: { id: true }
      });
      if (!existing) throw new Error("GAME_NOT_FOUND");
      await tx.game.update({
        where: { id },
        data: { deletedAt: new Date() }
      });
    });
  },

  /**
   * 恢复
   */
  async restore(id: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.game.findFirst({
        where: { id, deletedAt: { not: null } },
        select: { id: true }
      });
      if (!existing) throw new Error("GAME_NOT_FOUND");
      await tx.game.update({
        where: { id },
        data: { deletedAt: null }
      });
    });
  },

  /**
   * 硬删除（仅回收站使用）
   */
  async hardDelete(id: string): Promise<void> {
    await prisma.game.delete({ where: { id } });
  },

  // ===== DLC / 追加内容 =====

  async addAddOn(gameId: string, input: any): Promise<GameAddOn> {
    const parsed = createGameAddOnInputSchema.parse(input);
    const game = await prisma.game.findFirst({
      where: { id: gameId, deletedAt: null },
      select: { id: true }
    });
    if (!game) throw new Error("GAME_NOT_FOUND");

    const addOn = await prisma.gameAddOn.create({
      data: {
        gameId,
        name: parsed.name,
        type: parsed.type ?? null,
        amount: parsed.amount,
        purchaseDate: toDate(parsed.purchaseDate),
        purchaseChannel: parsed.purchaseChannel ?? null,
        orderNumber: parsed.orderNumber ?? null,
        includeInCost: parsed.includeInCost,
        description: parsed.description ?? null,
        attachment: parsed.attachment ?? null
      }
    });
    return mapGameAddOnToDTO(addOn);
  },

  async updateAddOn(gameId: string, addOnId: string, input: any): Promise<GameAddOn> {
    const parsed = updateGameAddOnInputSchema.parse(input);
    const addOn = await prisma.gameAddOn.findFirst({
      where: { id: addOnId, gameId },
      select: { id: true }
    });
    if (!addOn) throw new Error("ADDON_NOT_FOUND");

    const updateData: any = {};
    if (parsed.name !== undefined) updateData.name = parsed.name;
    if (parsed.type !== undefined) updateData.type = parsed.type ?? null;
    if (parsed.amount !== undefined) updateData.amount = parsed.amount;
    if (parsed.purchaseDate !== undefined) updateData.purchaseDate = toDate(parsed.purchaseDate);
    if (parsed.purchaseChannel !== undefined) updateData.purchaseChannel = parsed.purchaseChannel ?? null;
    if (parsed.orderNumber !== undefined) updateData.orderNumber = parsed.orderNumber ?? null;
    if (parsed.includeInCost !== undefined) updateData.includeInCost = parsed.includeInCost;
    if (parsed.description !== undefined) updateData.description = parsed.description ?? null;
    if (parsed.attachment !== undefined) updateData.attachment = parsed.attachment ?? null;

    const updated = await prisma.gameAddOn.update({
      where: { id: addOnId },
      data: updateData
    });
    return mapGameAddOnToDTO(updated);
  },

  async deleteAddOn(gameId: string, addOnId: string): Promise<void> {
    const addOn = await prisma.gameAddOn.findFirst({
      where: { id: addOnId, gameId },
      select: { id: true }
    });
    if (!addOn) throw new Error("ADDON_NOT_FOUND");
    await prisma.gameAddOn.delete({ where: { id: addOnId } });
  },

  // ===== 外部数据导入与重复检测（PRD 6.11） =====

  /**
   * 重复检测：
   * 1. 强匹配：source + externalId 已存在
   * 2. 弱匹配：title + platform + mediaFormat 已存在
   */
  async checkDuplicate(input: {
    source: string;
    externalId: string;
    title: string;
    platform: string;
    mediaFormat: string;
  }): Promise<{
    strongMatch: boolean;
    weakMatches: Array<{ id: string; title: string; platform: string; mediaFormat: string }>;
  }> {
    // 强匹配：GameExternalLink 表 source + externalId
    const strongLink = await prisma.gameExternalLink.findFirst({
      where: { source: input.source, externalId: input.externalId },
      select: { id: true }
    });

    // 弱匹配：title + platform + mediaFormat
    const weakGames = await prisma.game.findMany({
      where: {
        deletedAt: null,
        title: { equals: input.title },
        platform: input.platform,
        mediaFormat: input.mediaFormat as any
      },
      select: { id: true, title: true, platform: true, mediaFormat: true }
    });

    return {
      strongMatch: !!strongLink,
      weakMatches: weakGames.map((g) => ({
        id: g.id,
        title: g.title,
        platform: g.platform,
        mediaFormat: g.mediaFormat
      }))
    };
  },

  /**
   * 导入外部候选（PRD 6.11）
   * 1. 校验平台 / 载体
   * 2. 创建 Game
   * 3. 创建 GameExternalLink
   * 4. 异步下载封面到本地（失败保留 externalCoverUrl）
   */
  async importCandidate(input: {
    source: string;
    externalId: string;
    candidateSnapshot: any;
    userInput: {
      platform: string;
      mediaFormat: string;
      price: number;
      purchaseDate?: string | null;
      store?: string | null;
      region?: string | null;
      status: string;
      purchaseChannel?: string | null;
      orderNumber?: string | null;
      currency?: string;
    };
  }): Promise<{ game: Game; coverDownloaded: boolean; coverError?: string }> {
    const candidate = input.candidateSnapshot;
    const user = input.userInput;

    // 校验主机平台必须明确载体
    const mediaError = validateMediaFormatForPlatform(
      user.platform,
      user.mediaFormat as GameMediaFormat
    );
    if (mediaError) throw new Error(mediaError);

    // 卖出状态校验
    if (user.status === "SOLD") {
      const sellError = validateSellGame(user.mediaFormat as GameMediaFormat);
      if (sellError) throw new Error(sellError);
    }

    // 裁剪 rawSnapshot，避免把外部响应整包塞进 SQLite（PRD 6.9）
    const trimmedSnapshot = trimSnapshot(candidate);

    const game = await prisma.$transaction(async (tx) => {
      return tx.game.create({
        data: {
          title: candidate.title,
          originalTitle: candidate.originalTitle ?? null,
          description: candidate.description ?? null,
          // 先用外部 coverUrl，下载成功后更新为本地路径
          coverImage: candidate.coverUrl ?? null,
          externalCoverUrl: candidate.coverUrl ?? null,
          platform: user.platform,
          store: user.store ?? null,
          mediaFormat: user.mediaFormat as GameMediaFormat,
          status: user.status as GameStatus,
          price: user.price,
          currency: user.currency ?? "CNY",
          purchaseDate: toDate(user.purchaseDate),
          purchaseChannel: user.purchaseChannel ?? null,
          orderNumber: user.orderNumber ?? null,
          region: user.region ?? null,
          developer: (candidate.developers ?? []).join(", ") || null,
          publisher: (candidate.publishers ?? []).join(", ") || null,
          releaseDate: toDate(candidate.releaseDate),
          genres: (candidate.genres ?? []).join(", ") || null,
          externalLinks: {
            create: {
              source: input.source,
              externalId: input.externalId,
              url: candidate.storeUrl ?? null,
              rawSnapshot: trimmedSnapshot,
              lastSyncedAt: new Date()
            }
          }
        },
        include: gameDetailInclude
      });
    });

    // 异步下载封面到本地（失败不影响保存）
    let coverDownloaded = false;
    let coverError: string | undefined;
    if (candidate.coverUrl) {
      try {
        const { cacheGameCover } = await import("@/lib/game-metadata/image-cache");
        const result = await cacheGameCover(game.id, candidate.coverUrl);
        if (result.ok) {
          await prisma.game.update({
            where: { id: game.id },
            data: {
              coverImage: result.thumbnailPath,
              imageSyncedAt: new Date()
            }
          });
          coverDownloaded = true;
        } else {
          coverError = result.error;
        }
      } catch (e: any) {
        coverError = e?.message ?? "封面下载失败";
      }
    }

    const refreshed = await prisma.game.findFirst({
      where: { id: game.id },
      include: gameDetailInclude
    });
    return { game: mapGameToDTO(refreshed ?? game), coverDownloaded, coverError };
  },

  /**
   * 同步元数据（PRD 6.15）
   * 用户手动编辑过的字段永远不被外部刷新覆盖
   * 只刷新 coverImage / description / developer / publisher / releaseDate / genres
   */
  async syncMetadata(gameId: string, candidate: any): Promise<Game> {
    const game = await prisma.game.findFirst({
      where: { id: gameId, deletedAt: null },
      select: { id: true, externalCoverUrl: true }
    });
    if (!game) throw new Error("GAME_NOT_FOUND");

    const updateData: any = {};
    if (candidate.description) updateData.description = candidate.description;
    if (candidate.developers?.length) updateData.developer = candidate.developers.join(", ");
    if (candidate.publishers?.length) updateData.publisher = candidate.publishers.join(", ");
    if (candidate.releaseDate) updateData.releaseDate = toDate(candidate.releaseDate);
    if (candidate.genres?.length) updateData.genres = candidate.genres.join(", ");

    // 更新对应 externalLink 的 lastSyncedAt
    if (candidate.source && candidate.externalId) {
      await prisma.gameExternalLink.updateMany({
        where: { gameId, source: candidate.source, externalId: candidate.externalId },
        data: { lastSyncedAt: new Date(), rawSnapshot: trimSnapshot(candidate) }
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      return tx.game.update({
        where: { id: gameId },
        data: updateData,
        include: gameDetailInclude
      });
    });
    return mapGameToDTO(updated);
  },

  /**
   * 重试封面下载（PRD 6.12）
   * 用于图片下载失败后用户手动重试
   */
  async retryCoverDownload(gameId: string): Promise<{ ok: boolean; error?: string }> {
    const game = await prisma.game.findFirst({
      where: { id: gameId, deletedAt: null },
      select: { id: true, externalCoverUrl: true }
    });
    if (!game) throw new Error("GAME_NOT_FOUND");
    if (!game.externalCoverUrl) {
      return { ok: false, error: "没有可重试的外部封面 URL" };
    }

    try {
      const { cacheGameCover } = await import("@/lib/game-metadata/image-cache");
      const result = await cacheGameCover(game.id, game.externalCoverUrl);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }
      await prisma.game.update({
        where: { id: gameId },
        data: {
          coverImage: result.thumbnailPath,
          imageSyncedAt: new Date()
        }
      });
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message ?? "封面下载失败" };
    }
  }
};

/**
 * 裁剪 rawSnapshot，避免把外部响应整包塞进 SQLite（PRD 6.9）
 * 只保留 id / name / release_date / platforms / genres / developers / publishers
 */
function trimSnapshot(candidate: any): string {
  const trimmed = {
    source: candidate.source,
    externalId: candidate.externalId,
    title: candidate.title,
    originalTitle: candidate.originalTitle ?? null,
    releaseDate: candidate.releaseDate ?? null,
    platforms: candidate.platforms ?? [],
    genres: candidate.genres ?? [],
    developers: candidate.developers ?? [],
    publishers: candidate.publishers ?? [],
    coverUrl: candidate.coverUrl ?? null,
    storeUrl: candidate.storeUrl ?? null
  };
  return JSON.stringify(trimmed);
}
