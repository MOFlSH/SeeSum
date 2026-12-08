import { paginate, type Pagination } from "@/lib/pagination";
import { summarizeGameList, type GameListPage } from "./list-summary";
import { sortWishlist } from "./wishlist-sort";
import { prisma } from "@/lib/prisma";
import { createGameSchema, updateGameSchema } from "@/lib/games/schemas";
import { gameError } from "@/lib/games/errors";
import type { GameDatabase } from "@/lib/games/database";
import { toGameDTO, type MapperExternalLink, type MapperGame, type MapperOwnership, type MapperWish } from "@/lib/games/mappers";
import type { GameAcquisitionType, GameDTO, GameMediaFormat, GameOwnershipStatus, GamePlayStatus } from "@/lib/games/types";

export type GameListFilters = {
  view: "library" | "history" | "wishlist";
  search?: string;
  platform?: string;
  ownershipStatus?: GameOwnershipStatus;
  playStatus?: GamePlayStatus;
  acquisitionType?: GameAcquisitionType;
  mediaFormat?: GameMediaFormat;
  store?: string;
  genre?: string;
  ratingMin?: number;
  ratingMax?: number;
  sort?: "recent_purchase" | "total_invested" | "current_invested" | "rating" | "title" | "updated" | "priority" | "target_price" | "wish_created";
  deleted?: boolean;
  excludeId?: string;
  wishPriority?: "HIGH" | "MEDIUM" | "LOW";
  wishPlatform?: string;
};

export type DuplicateCandidate = {
  title: string;
  originalTitle?: string | null;
  releaseDate?: Date | string | null;
  developer?: string | null;
  externalLinks?: Array<{ source: string; externalId: string | null }>;
};

export type DuplicateMatch = {
  gameId: string;
  title: string;
  matchType: "strong" | "high" | "medium";
  matchedBy: string[];
};

export type GameMergeInput = {
  sourceId: string;
  targetId: string;
  selectedFields: Partial<{
    title: string;
    originalTitle: string | null;
    sortTitle: string | null;
    description: string | null;
    coverImage: string | null;
    heroImage: string | null;
    developer: string | null;
    publisher: string | null;
    releaseDate: Date | string | null;
    genres: string | null;
    playStatus: GamePlayStatus;
    rating: number | null;
    notes: string | null;
  }>;
  wishResolution?: "keep_target" | "keep_source";
};

export type GameCatalogMetadataCandidate = Partial<{
  title: string;
  originalTitle: string | null;
  sortTitle: string | null;
  description: string | null;
  coverImage: string | null;
  heroImage: string | null;
  developer: string | null;
  publisher: string | null;
  releaseDate: Date | string | null;
  genres: string | null;
  externalLinks: Array<{ source: string; externalId: string | null; url?: string | null }>;
}>;

export interface GameCatalogService {
  list(filters: GameListFilters): Promise<GameDTO[]>;
  listPage(filters: GameListFilters, pagination: Pagination): Promise<GameListPage>;
  getById(id: string): Promise<GameDTO | null>;
  create(input: unknown): Promise<GameDTO>;
  update(id: string, input: unknown): Promise<GameDTO>;
  softDelete(id: string): Promise<GameDTO>;
  restore(id: string): Promise<GameDTO>;
  hardDelete(id: string): Promise<void>;
  findDuplicates(candidate: DuplicateCandidate): Promise<DuplicateMatch[]>;
  merge(input: GameMergeInput): Promise<GameDTO>;
  syncMetadata(id: string, candidate: GameCatalogMetadataCandidate): Promise<GameDTO>;
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const HISTORY_STATUSES: GameOwnershipStatus[] = ["SOLD", "RETURNED", "ACCESS_ENDED"];

function normalizeTitle(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function effectiveSortTitle(sortTitle: string | null | undefined, title: string): string {
  return sortTitle?.trim() || title.trim();
}

function buildViewWhere(view: GameListFilters["view"]) {
  switch (view) {
    case "library":
      return { ownerships: { some: { deletedAt: null } } };
    case "history":
      return {
        AND: [
          { ownerships: { some: { deletedAt: null, ownershipStatus: { in: HISTORY_STATUSES } } } },
          { ownerships: { none: { deletedAt: null, ownershipStatus: "ACTIVE" } } }
        ]
      };
      case "wishlist":
        return { wish: { isNot: null } };
  }
}

const LIST_GAME_SELECT = {
  id: true,
  title: true,
  originalTitle: true,
  sortTitle: true,
  coverImage: true,
  heroImage: true,
  externalCoverUrl: true,
  imageSyncedAt: true,
  developer: true,
  publisher: true,
  releaseDate: true,
  genres: true,
  playStatus: true,
  rating: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  wish: {
    select: {
      id: true,
      gameId: true,
      desiredPlatform: true,
      priority: true,
      targetPrice: true,
      targetCurrency: true,
      notes: true,
      createdAt: true,
      updatedAt: true
    }
  },
  ownerships: {
    where: { deletedAt: null },
    select: {
      id: true,
      gameId: true,
      editionName: true,
      platform: true,
      region: true,
      mediaFormat: true,
      acquisitionType: true,
      ownershipStatus: true,
      store: true,
      purchaseChannel: true,
      orderNumber: true,
      originalPrice: true,
      originalCurrency: true,
      paidAmountCny: true,
      purchaseDate: true,
      soldOriginalPrice: true,
      soldOriginalCurrency: true,
      soldAmountCny: true,
      soldDate: true,
      soldChannel: true,
      wishTargetPriceSnapshot: true,
      wishTargetCurrencySnapshot: true,
      deletedAt: true,
      createdAt: true,
      updatedAt: true,
      addOns: {
        where: { deletedAt: null },
        select: {
          id: true,
          ownershipId: true,
          name: true,
          type: true,
          originalAmount: true,
          originalCurrency: true,
          paidAmountCny: true,
          purchaseDate: true,
          purchaseChannel: true,
          orderNumber: true,
          includeInCost: true,
          description: true,
          attachment: true,
          deletedAt: true,
          createdAt: true,
          updatedAt: true
        }
      }
    }
  }
} as const;

// 全集合仅保留排序、成本和摘要所需字段，当前页再补齐卡片与编辑字段。
const LIST_SUMMARY_SELECT = {
  id: true, title: true, sortTitle: true, playStatus: true, rating: true, updatedAt: true,
  wish: { select: { id: true, gameId: true, priority: true, targetPrice: true, targetCurrency: true, createdAt: true } },
  ownerships: { where: { deletedAt: null }, select: {
    id: true, gameId: true, platform: true, acquisitionType: true, ownershipStatus: true,
    paidAmountCny: true, purchaseDate: true, soldAmountCny: true, soldDate: true, createdAt: true,
    addOns: { where: { deletedAt: null }, select: { id: true, paidAmountCny: true, purchaseDate: true, includeInCost: true } },
  } },
} as const;

const DETAIL_INCLUDE = {
  ownerships: { include: { addOns: true } },
  wish: true,
  externalLinks: true
} as const;

function latestPurchaseTime(dto: GameDTO): number {
  return Math.max(0, ...dto.ownerships.map((o) => (o.purchaseDate ? new Date(o.purchaseDate).getTime() : 0)));
}

export function createGameCatalogService(db: GameDatabase): GameCatalogService {
  async function list(filters: GameListFilters, summaryOnly = false): Promise<GameDTO[]> {
      const ownershipFilter: Record<string, unknown> = { deletedAt: null };
      if (filters.platform) ownershipFilter.platform = filters.platform;
      if (filters.ownershipStatus) ownershipFilter.ownershipStatus = filters.ownershipStatus;
      if (filters.acquisitionType) ownershipFilter.acquisitionType = filters.acquisitionType;
      if (filters.mediaFormat) ownershipFilter.mediaFormat = filters.mediaFormat;
      if (filters.store) ownershipFilter.store = filters.store;

      const where: Record<string, unknown> = {
        deletedAt: filters.deleted ? { not: null } : null,
        ...buildViewWhere(filters.view)
      };
      if (filters.excludeId) where.id = { not: filters.excludeId };
      if (filters.view === "wishlist" && (filters.wishPriority || filters.wishPlatform)) {
        where.wish = {
          is: {
            ...(filters.wishPriority ? { priority: filters.wishPriority } : {}),
            ...(filters.wishPlatform ? { desiredPlatform: filters.wishPlatform } : {})
          }
        };
      }
      if (filters.search) {
        where.OR = [
          { title: { contains: filters.search } },
          { originalTitle: { contains: filters.search } },
          { sortTitle: { contains: filters.search } }
        ];
      }
      if (filters.playStatus) where.playStatus = filters.playStatus;
      if (filters.genre) where.genres = { contains: filters.genre };
      if (filters.ratingMin != null || filters.ratingMax != null) {
        where.rating = {
          ...(filters.ratingMin != null ? { gte: filters.ratingMin } : {}),
          ...(filters.ratingMax != null ? { lte: filters.ratingMax } : {})
        };
      }
      if (Object.keys(ownershipFilter).length > 1) {
        where.ownerships = { some: ownershipFilter };
      }

      let orderBy: unknown;
      if (filters.sort === "rating") orderBy = [{ rating: "desc" as const }, { id: "asc" as const }];
      else if (filters.sort === "title") orderBy = [{ sortTitle: "asc" as const }, { title: "asc" as const }, { id: "asc" as const }];
      else if (filters.sort === "updated") orderBy = [{ updatedAt: "desc" as const }, { id: "asc" as const }];
      else orderBy = [{ updatedAt: "desc" as const }, { id: "asc" as const }];

      const rows = await db.game.findMany({
        where: where as never,
        orderBy: orderBy as never,
        select: summaryOnly ? LIST_SUMMARY_SELECT : LIST_GAME_SELECT
      });

      const dtos: GameDTO[] = rows.map((row) =>
        toGameDTO(
          { ...row, description: null, notes: null } as unknown as MapperGame,
          row.ownerships as unknown as MapperOwnership[],
          row.wish as unknown as MapperWish | null,
          [] as MapperExternalLink[]
        )
      );

      if (filters.sort === "recent_purchase") {
        dtos.sort((a, b) => latestPurchaseTime(b) - latestPurchaseTime(a));
      } else if (filters.sort === "total_invested") {
        dtos.sort((a, b) => b.summary.totalInvested - a.summary.totalInvested);
      } else if (filters.sort === "current_invested") {
        dtos.sort((a, b) => b.summary.currentInvested - a.summary.currentInvested);
      } else if (filters.sort === "title") {
        dtos.sort((a, b) => {
          const bySortTitle = effectiveSortTitle(a.sortTitle, a.title).localeCompare(
            effectiveSortTitle(b.sortTitle, b.title),
            undefined,
            { sensitivity: "base" }
          );
          return bySortTitle || a.id.localeCompare(b.id);
        });
      }

      return filters.view === "wishlist" ? sortWishlist(dtos, filters.sort ?? "priority") : dtos;
  }
  return {
    list,
    async listPage(filters, pagination) {
      const all = await list(filters, true);
      const result = paginate(all, pagination);
      const rows = result.items.length ? await db.game.findMany({
        where: { id: { in: result.items.map(game => game.id) }, deletedAt: filters.deleted ? { not: null } : null },
        select: LIST_GAME_SELECT,
      }) : [];
      const byId = new Map(rows.map(row => [row.id, toGameDTO(
        { ...row, description: null, notes: null } as unknown as MapperGame,
        row.ownerships as unknown as MapperOwnership[], row.wish as unknown as MapperWish | null, [],
      )]));
      return { ...result, items: result.items.flatMap(game => {
        const item = byId.get(game.id);
        return item ? [item] : [];
      }), summary: summarizeGameList(all) };
    },

    async getById(id: string): Promise<GameDTO | null> {
      const row = await db.game.findUnique({ where: { id }, include: DETAIL_INCLUDE });
      if (!row) return null;
      return toGameDTO(
        row as unknown as MapperGame,
        (row as { ownerships: MapperOwnership[] }).ownerships,
        (row as { wish: MapperWish | null }).wish,
        (row as { externalLinks: MapperExternalLink[] }).externalLinks
      );
    },

    async create(input: unknown): Promise<GameDTO> {
      const parsed = createGameSchema.parse(input);
      const created = await db.game.create({
        data: {
          title: parsed.title,
          originalTitle: parsed.originalTitle ?? null,
            sortTitle: effectiveSortTitle(parsed.sortTitle, parsed.title),
          description: parsed.description ?? null,
          coverImage: parsed.coverImage ?? null,
          heroImage: parsed.heroImage ?? null,
          externalCoverUrl: parsed.externalCoverUrl ?? null,
          imageSyncedAt: toDate(parsed.imageSyncedAt),
          developer: parsed.developer ?? null,
          publisher: parsed.publisher ?? null,
          releaseDate: toDate(parsed.releaseDate),
          genres: parsed.genres ?? null,
          playStatus: parsed.playStatus,
          rating: parsed.rating ?? null,
          notes: parsed.notes ?? null
        }
      });
      return toGameDTO(created as unknown as MapperGame, [], null, []);
    },

    async update(id: string, input: unknown): Promise<GameDTO> {
      const parsed = updateGameSchema.parse(input);
      const existing = await db.game.findFirst({ where: { id, deletedAt: null } });
      if (!existing) throw gameError("GAME_NOT_FOUND");

      const data: Record<string, unknown> = {};
      if (parsed.title !== undefined) data.title = parsed.title;
      if (parsed.originalTitle !== undefined) data.originalTitle = parsed.originalTitle;
      if (parsed.sortTitle !== undefined) data.sortTitle = effectiveSortTitle(parsed.sortTitle, parsed.title ?? existing.title);
      else if (parsed.title !== undefined && (!existing.sortTitle || existing.sortTitle.trim() === existing.title.trim())) {
        data.sortTitle = parsed.title;
      }
      if (parsed.description !== undefined) data.description = parsed.description;
      if (parsed.coverImage !== undefined) data.coverImage = parsed.coverImage;
      if (parsed.heroImage !== undefined) data.heroImage = parsed.heroImage;
      if (parsed.externalCoverUrl !== undefined) data.externalCoverUrl = parsed.externalCoverUrl;
      if (parsed.imageSyncedAt !== undefined) data.imageSyncedAt = toDate(parsed.imageSyncedAt);
      if (parsed.developer !== undefined) data.developer = parsed.developer;
      if (parsed.publisher !== undefined) data.publisher = parsed.publisher;
      if (parsed.releaseDate !== undefined) data.releaseDate = toDate(parsed.releaseDate);
      if (parsed.genres !== undefined) data.genres = parsed.genres;
      if (parsed.playStatus !== undefined) data.playStatus = parsed.playStatus;
      if (parsed.rating !== undefined) data.rating = parsed.rating;
      if (parsed.notes !== undefined) data.notes = parsed.notes;

      const updated = await db.game.update({ where: { id }, data });
      return this.getById(updated.id) as Promise<GameDTO>;
    },

    async softDelete(id: string): Promise<GameDTO> {
      const result = await db.game.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date() }
      });
      if (result.count !== 1) throw gameError("GAME_NOT_FOUND");
      return (await this.getById(id)) as GameDTO;
    },

    async restore(id: string): Promise<GameDTO> {
      const result = await db.game.updateMany({
        where: { id, deletedAt: { not: null } },
        data: { deletedAt: null }
      });
      if (result.count !== 1) throw gameError("GAME_NOT_FOUND");
      return (await this.getById(id)) as GameDTO;
    },

    async hardDelete(id: string): Promise<void> {
      await db.game.delete({ where: { id } });
    },

    async findDuplicates(candidate: DuplicateCandidate): Promise<DuplicateMatch[]> {
      const games = await db.game.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          title: true,
          originalTitle: true,
          sortTitle: true,
          developer: true,
          releaseDate: true,
          externalLinks: { select: { source: true, externalId: true } }
        }
      });

      const candidateTitle = normalizeTitle(candidate.title);
      const candidateYear = candidate.releaseDate
        ? new Date(candidate.releaseDate).getFullYear()
        : null;
      const candidateDev = candidate.developer?.trim().toLocaleLowerCase() ?? null;

      const matches: DuplicateMatch[] = [];
      for (const game of games) {
        const strongLink = (candidate.externalLinks ?? []).find((link) => {
          if (!link.externalId) return false;
          return game.externalLinks.some(
            (gl) => gl.source === link.source && gl.externalId === link.externalId
          );
        });
        if (strongLink) {
          matches.push({
            gameId: game.id,
            title: game.title,
            matchType: "strong",
            matchedBy: [`external:${strongLink.source}:${strongLink.externalId}`]
          });
          continue;
        }

        const gameTitles = [game.title, game.originalTitle, game.sortTitle].filter(
          Boolean
        ) as string[];
        const titleMatches = gameTitles.some((t) => normalizeTitle(t) === candidateTitle);
        if (!titleMatches) continue;

        const gameYear = game.releaseDate ? new Date(game.releaseDate).getFullYear() : null;
        const yearMatches = candidateYear !== null && gameYear === candidateYear;
        const devMatches =
          candidateDev !== null &&
          game.developer != null &&
          game.developer.trim().toLocaleLowerCase() === candidateDev;

        if (yearMatches && devMatches) {
          matches.push({
            gameId: game.id,
            title: game.title,
            matchType: "high",
            matchedBy: ["title", "release-year", "developer"]
          });
        } else {
          matches.push({
            gameId: game.id,
            title: game.title,
            matchType: "medium",
            matchedBy: ["title"]
          });
        }
      }
      return matches;
    },

    async merge(input: GameMergeInput): Promise<GameDTO> {
      if (input.sourceId === input.targetId) {
        throw gameError("MERGE_SAME_GAME");
      }
      return db.$transaction(async (tx) => {
        const source = await tx.game.findUnique({
          where: { id: input.sourceId },
          include: { wish: true }
        });
        const target = await tx.game.findUnique({
          where: { id: input.targetId },
          include: { wish: true }
        });
        if (!source || !target || source.deletedAt || target.deletedAt) {
          throw gameError("GAME_NOT_FOUND");
        }

        const data: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(input.selectedFields)) {
          if (value !== undefined) {
            data[key] = key === "releaseDate" ? toDate(value as Date | string | null) : value;
          }
        }
        if (Object.keys(data).length > 0) {
          await tx.game.update({ where: { id: target.id }, data });
        }

        await tx.gameOwnership.updateMany({ where: { gameId: source.id }, data: { gameId: target.id } });
        await tx.gameExternalLink.updateMany({ where: { gameId: source.id }, data: { gameId: target.id } });

        if (source.wish) {
          if (target.wish) {
            if (input.wishResolution === "keep_source") {
              await tx.gameWish.delete({ where: { id: target.wish.id } });
              await tx.gameWish.update({ where: { id: source.wish.id }, data: { gameId: target.id } });
            } else {
              await tx.gameWish.delete({ where: { id: source.wish.id } });
            }
          } else {
            await tx.gameWish.update({ where: { id: source.wish.id }, data: { gameId: target.id } });
          }
        }

        await tx.game.update({ where: { id: source.id }, data: { deletedAt: new Date() } });

        const merged = await tx.game.findUnique({
          where: { id: target.id },
          include: DETAIL_INCLUDE
        });
        return toGameDTO(
          merged as unknown as MapperGame,
          (merged as { ownerships: MapperOwnership[] }).ownerships,
          (merged as { wish: MapperWish | null }).wish,
          (merged as { externalLinks: MapperExternalLink[] }).externalLinks
        );
      });
    },

    async syncMetadata(id: string, candidate: GameCatalogMetadataCandidate): Promise<GameDTO> {
      const existing = await db.game.findFirst({ where: { id, deletedAt: null } });
      if (!existing) throw gameError("GAME_NOT_FOUND");

      const data: Record<string, unknown> = {};
      if (candidate.title !== undefined) {
        data.title = candidate.title;
        if (candidate.sortTitle === undefined && (!existing.sortTitle || existing.sortTitle.trim() === existing.title.trim())) {
          data.sortTitle = candidate.title;
        }
      }
      if (candidate.originalTitle !== undefined) data.originalTitle = candidate.originalTitle;
      if (candidate.sortTitle !== undefined) data.sortTitle = effectiveSortTitle(candidate.sortTitle, candidate.title ?? existing.title);
      if (candidate.description !== undefined) data.description = candidate.description;
      if (candidate.coverImage !== undefined) data.coverImage = candidate.coverImage;
      if (candidate.heroImage !== undefined) data.heroImage = candidate.heroImage;
      if (candidate.developer !== undefined) data.developer = candidate.developer;
      if (candidate.publisher !== undefined) data.publisher = candidate.publisher;
      if (candidate.releaseDate !== undefined) data.releaseDate = toDate(candidate.releaseDate);
      if (candidate.genres !== undefined) data.genres = candidate.genres;

      if (Object.keys(data).length > 0) {
        await db.game.update({ where: { id }, data });
      }

      for (const link of candidate.externalLinks ?? []) {
        if (!link.externalId) continue;
        const existingLink = await db.gameExternalLink.findFirst({
          where: { gameId: id, source: link.source, externalId: link.externalId }
        });
        if (existingLink) {
          await db.gameExternalLink.update({
            where: { id: existingLink.id },
            data: { url: link.url ?? existingLink.url, lastSyncedAt: new Date() }
          });
        } else {
          await db.gameExternalLink.create({
            data: {
              gameId: id,
              source: link.source,
              externalId: link.externalId,
              url: link.url ?? null,
              lastSyncedAt: new Date()
            }
          });
        }
      }

      return (await this.getById(id)) as GameDTO;
    }
  };
}

export const gameCatalogService: GameCatalogService = createGameCatalogService(prisma);
