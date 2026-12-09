import type { Prisma } from "@prisma/client";
import { toGameDTO, toGameOwnershipDTO, toGameWishDTO } from "@/lib/games/mappers";
import type { GameDTO, GameOwnershipDTO, GameWishDTO } from "@/lib/games/types";
import { gameError } from "@/lib/games/errors";
import { isPlatformMediaCombinationValid, isReservedPlatformValue } from "@/lib/games/platforms";
import { isWishPriceCurrencyPairValid, updateWishSchema } from "@/lib/games/schemas";
import type { GameDatabase } from "@/lib/games/database";

/**
 * 候选导入服务（Task 12）。
 *
 * 职责：
 * - classify：对候选快照做四级分类（NEW_GAME / ADD_OWNERSHIP / POSSIBLE_DUPLICATE / EXACT_OWNERSHIP_EXISTS）。
 * - import：事务性应用一次导入（创建或复用档案、外部链接、持有版本或愿望、封面缓存）。
 *
 * 契约（PRD 12.1 / 12.2）：
 * - 外部候选快照永远不包含 playtime 等游玩时长字段。
 * - 元数据同步可更新档案标题等元数据，但绝不覆盖本地评分、游玩状态与备注。
 * - 付费购入必须填写人民币实际支付金额；Steam 导入等客观缺失数据允许 paidAmountCny = null
 *   （由统计质量面板以 missing-paid-cny 提示补全）。
 */

/** 候选快照：来源、外部 ID 与元数据。不含任何游玩时长字段。 */
export type ImportCandidateSnapshot = {
  source: string;
  externalId: string;
  title: string;
  originalTitle?: string | null;
  /** 简介：搜索候选通常为空，导入前由 enrichImportSnapshot 补齐 */
  description?: string | null;
  releaseDate?: Date | string | null;
  developer?: string | null;
  publisher?: string | null;
  genres?: string | null;
  coverUrl?: string | null;
  /** 分类提示：用于精确判定「同一平台版本已存在」 */
  platformHint?: string;
};

export type ImportClass =
  | "NEW_GAME"
  | "ADD_OWNERSHIP"
  | "POSSIBLE_DUPLICATE"
  | "EXACT_OWNERSHIP_EXISTS";

export type ImportClassifyResult = {
  klass: ImportClass;
  /** 弱匹配候选（POSSIBLE_DUPLICATE 时给出，供用户确认） */
  matches: Array<{ gameId: string; title: string }>;
};

export type DuplicateDecision =
  | { action: "create_separate" }
  | { action: "use_existing"; targetGameId: string };

export type ImportOwnershipInput = {
  platform: string;
  mediaFormat: "DIGITAL" | "CARTRIDGE" | "DISC";
  acquisitionType: "PURCHASED" | "FREE_CLAIM" | "GIFT" | "SUBSCRIPTION" | "BORROWED";
  paidAmountCny?: number | null;
  purchaseDate?: Date | string | null;
  store?: string | null;
  editionName?: string | null;
  region?: string | null;
  purchaseChannel?: string | null;
  orderNumber?: string | null;
};

export type ImportWishInput = {
  desiredPlatform?: string | null;
  priority?: "HIGH" | "MEDIUM" | "LOW";
  targetPrice?: number | null;
  targetCurrency?: string | null;
  notes?: string | null;
};

export type ImportCandidateBody = {
  destination: "ownership" | "wishlist";
  candidateSnapshot: ImportCandidateSnapshot;
  ownershipInput?: ImportOwnershipInput;
  wishInput?: ImportWishInput;
  duplicateDecision?: DuplicateDecision;
};

export type ImportResult = {
  game: GameDTO;
  ownership?: GameOwnershipDTO;
  wish?: GameWishDTO;
  coverDownloaded: boolean;
  warnings: string[];
};

function normalizeTitle(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function sameYear(a: Date | string | null | undefined, b: Date | string | null | undefined): boolean {
  if (!a || !b) return true; // 缺失视为不参与匹配
  const ya = typeof a === "string" ? new Date(a).getFullYear() : a.getFullYear();
  const yb = typeof b === "string" ? new Date(b).getFullYear() : b.getFullYear();
  if (Number.isNaN(ya) || Number.isNaN(yb)) return true;
  return ya === yb;
}

function developerMatches(
  candidate: string | null | undefined,
  game: { developer: string | null }
): boolean {
  if (!candidate) return true;
  if (!game.developer) return true;
  return normalizeTitle(candidate) === normalizeTitle(game.developer);
}

export interface GameImportService {
  classify(snapshot: ImportCandidateSnapshot): Promise<ImportClassifyResult>;
  classifyMany(snapshots: ImportCandidateSnapshot[]): Promise<ImportClassifyResult[]>;
  importCandidate(body: ImportCandidateBody): Promise<ImportResult>;
}

export function createGameImportService(db: GameDatabase): GameImportService {
  async function findGameByExternalLink(
    tx: Prisma.TransactionClient,
    source: string,
    externalId: string
  ) {
    const link = await tx.gameExternalLink.findFirst({
      where: { source, externalId, game: { deletedAt: null } },
      include: { game: true }
    });
    return link?.game ?? null;
  }

  async function findBestWeakMatch(
    tx: Prisma.TransactionClient,
    snapshot: ImportCandidateSnapshot
  ) {
    // 归一化标题全等候选，再按开发者与年份收窄（返回完整行以便后续更新）
    const title = normalizeTitle(snapshot.title);
    const candidates = await tx.game.findMany({ where: { deletedAt: null } });
    return candidates.find(
      (game) => {
        const titleMatches =
          normalizeTitle(game.title) === title ||
          (snapshot.originalTitle != null && normalizeTitle(game.title) === normalizeTitle(snapshot.originalTitle)) ||
          (game.originalTitle != null && normalizeTitle(game.originalTitle) === title) ||
          (snapshot.originalTitle != null && game.originalTitle != null && normalizeTitle(game.originalTitle) === normalizeTitle(snapshot.originalTitle));
        return titleMatches && developerMatches(snapshot.developer, game) && sameYear(snapshot.releaseDate, game.releaseDate);
      }
    ) ?? null;
  }

  async function classify(snapshot: ImportCandidateSnapshot): Promise<ImportClassifyResult> {
    const { source, externalId, title, releaseDate, developer, platformHint } = snapshot;

    // 1. 强匹配：同数据源同 externalId 已存在 → 追加持有版本
    const link = await db.gameExternalLink.findFirst({
      where: { source, externalId, game: { deletedAt: null } },
      select: { gameId: true, game: { select: { id: true, title: true } } }
    });
    if (link) {
      // 若同一平台版本已存在 → 精确重复警告
      const ownership = await db.gameOwnership.findFirst({
        where: {
          gameId: link.gameId,
          deletedAt: null,
          ownershipStatus: "ACTIVE",
          ...(platformHint ? { platform: platformHint } : {})
        },
        select: { id: true }
      });
      if (ownership) {
        return { klass: "EXACT_OWNERSHIP_EXISTS", matches: [] };
      }
      return { klass: "ADD_OWNERSHIP", matches: [{ gameId: link.gameId, title: link.game.title }] };
    }

    // 2. 弱匹配：标题（或原题）+ 开发者 + 年份 → 疑似重复
    const normalized = normalizeTitle(title);
    const weak = await db.game.findMany({
      where: { deletedAt: null },
      select: { id: true, title: true, originalTitle: true, developer: true, releaseDate: true }
    });
    const titleMatches = weak.filter(
      (game) =>
        normalizeTitle(game.title) === normalized ||
        (snapshot.originalTitle != null && normalizeTitle(game.title) === normalizeTitle(snapshot.originalTitle)) ||
        (game.originalTitle != null && normalizeTitle(game.originalTitle) === normalized)
    );
    const scored = titleMatches.filter(
      (game) => developerMatches(developer, game) && sameYear(releaseDate, game.releaseDate)
    );

    if (scored.length > 0) {
      // 弱匹配只提示用户确认（可能是重制 / 不同条目），不自动判定精确重复；
      // EXACT_OWNERSHIP_EXISTS 仅在强匹配（同 externalId）且同平台版本已存在时成立。
      return {
        klass: "POSSIBLE_DUPLICATE",
        matches: scored.map((game) => ({ gameId: game.id, title: game.title }))
      };
    }

    return { klass: "NEW_GAME", matches: [] };
  }

  /** 导入预览一次读取匹配字段，标题索引与外部 ID 索引供全部候选复用。 */
  async function classifyMany(snapshots: ImportCandidateSnapshot[]): Promise<ImportClassifyResult[]> {
    if (snapshots.length === 0) return [];
    const games = await db.game.findMany({
      where: { deletedAt: null },
      select: {
        id: true, title: true, originalTitle: true, developer: true, releaseDate: true,
        externalLinks: { where: { source: { in: [...new Set(snapshots.map(row => row.source))] } }, select: { source: true, externalId: true } },
        ownerships: { where: { deletedAt: null, ownershipStatus: "ACTIVE" }, select: { platform: true } },
      },
    });
    const byExternalId = new Map<string, typeof games[number]>();
    const byTitle = new Map<string, typeof games>();
    for (const game of games) {
      for (const link of game.externalLinks) {
        if (link.externalId) byExternalId.set(JSON.stringify([link.source, link.externalId]), game);
      }
      for (const title of new Set([game.title, game.originalTitle].filter((value): value is string => Boolean(value)).map(normalizeTitle))) {
        const rows = byTitle.get(title) ?? [];
        rows.push(game); byTitle.set(title, rows);
      }
    }
    return snapshots.map(snapshot => {
      const game = byExternalId.get(JSON.stringify([snapshot.source, snapshot.externalId]));
      if (game) {
        if (game.ownerships.some(row => !snapshot.platformHint || row.platform === snapshot.platformHint)) return { klass: "EXACT_OWNERSHIP_EXISTS", matches: [] };
        return { klass: "ADD_OWNERSHIP", matches: [{ gameId: game.id, title: game.title }] };
      }
      const candidates = new Map<string, typeof games[number]>();
      for (const title of [snapshot.title, snapshot.originalTitle]) {
        if (!title) continue;
        for (const match of byTitle.get(normalizeTitle(title)) ?? []) candidates.set(match.id, match);
      }
      const matches = [...candidates.values()].filter(row => developerMatches(snapshot.developer, row) && sameYear(snapshot.releaseDate, row.releaseDate))
        .map(row => ({ gameId: row.id, title: row.title }));
      return { klass: matches.length ? "POSSIBLE_DUPLICATE" : "NEW_GAME", matches };
    });
  }

  async function importCandidate(body: ImportCandidateBody): Promise<ImportResult> {
    const { destination, candidateSnapshot, ownershipInput, duplicateDecision } = body;
    const { source, externalId, title, coverUrl } = candidateSnapshot;
    const warnings: string[] = [];

    // 在事务前复用统一愿望校验：非法平台 / 金额组合不得创建或修改任何数据。
    // 使用 update 语义（无默认值）避免未提供的字段覆盖已有愿望。
    const validatedWishInput =
      destination === "wishlist" ? updateWishSchema.parse(body.wishInput ?? {}) : null;

    const result = await db.$transaction(async (tx) => {
      // 1. 定位或创建档案
      let game = await findGameByExternalLink(tx, source, externalId);

      if (game && duplicateDecision?.action === "use_existing" && game.id !== duplicateDecision.targetGameId) {
        throw gameError("GAME_DUPLICATE", "外部链接已属于其他游戏档案，不能迁移到指定目标");
      }

      if (!game) {
        if (duplicateDecision?.action === "use_existing") {
          game = await tx.game.findFirst({
            where: { id: duplicateDecision.targetGameId, deletedAt: null }
          });
          if (!game) throw gameError("GAME_NOT_FOUND");
        } else if (duplicateDecision?.action !== "create_separate") {
          const weakMatch = await findBestWeakMatch(tx, candidateSnapshot);
          if (weakMatch) {
            throw gameError("GAME_DUPLICATE", "疑似重复游戏，需要用户确认");
          }
        }
      }

      if (!game) {
        game = await tx.game.create({
          data: {
            title,
            sortTitle: title,
            originalTitle: candidateSnapshot.originalTitle ?? null,
            description: candidateSnapshot.description ?? null,
            developer: candidateSnapshot.developer ?? null,
            publisher: candidateSnapshot.publisher ?? null,
            releaseDate: candidateSnapshot.releaseDate ? new Date(candidateSnapshot.releaseDate) : null,
            genres: candidateSnapshot.genres ?? null
          }
        });
      } else {
        // 复用档案：同步元数据，但绝不覆盖评分、游玩状态与备注
        await tx.game.update({
          where: { id: game.id },
          data: {
            title,
            sortTitle: game.sortTitle ?? title,
            originalTitle: candidateSnapshot.originalTitle ?? game.originalTitle ?? null,
            description: candidateSnapshot.description ?? game.description ?? null,
            developer: candidateSnapshot.developer ?? game.developer ?? null,
            publisher: candidateSnapshot.publisher ?? game.publisher ?? null,
            releaseDate: candidateSnapshot.releaseDate ? new Date(candidateSnapshot.releaseDate) : game.releaseDate,
            genres: candidateSnapshot.genres ?? game.genres ?? null
          }
        });
        game = await tx.game.findUniqueOrThrow({ where: { id: game.id } });
      }

      // 2. 外部链接（幂等）
      const existingLink = await tx.gameExternalLink.findFirst({
        where: { gameId: game.id, source, externalId }
      });
      if (!existingLink) {
        await tx.gameExternalLink.create({
          data: {
            gameId: game.id,
            source,
            externalId,
            url: source === "steam" ? `https://store.steampowered.com/app/${externalId}` : null
          }
        });
      }

      // 3. 目的地写入
      let ownershipId: string | null = null;
      let wishId: string | null = null;

      if (destination === "ownership") {
        if (!ownershipInput?.platform) {
          throw gameError("INVALID_INPUT", "导入持有版本必须提供平台");
        }
        if (isReservedPlatformValue(ownershipInput.platform)) {
          throw gameError("INVALID_INPUT", "导入持有版本不能使用内部筛选标识作为平台");
        }
        const mediaFormat = ownershipInput.mediaFormat ?? "DIGITAL";
        if (
          !isPlatformMediaCombinationValid({
            platform: ownershipInput.platform,
            mediaFormat
          })
        ) {
          throw gameError("INVALID_INPUT", "该载体与所选平台不兼容");
        }
        const ownership = await tx.gameOwnership.create({
          data: {
            gameId: game.id,
            platform: ownershipInput.platform,
            mediaFormat,
            acquisitionType: ownershipInput.acquisitionType ?? "FREE_CLAIM",
            paidAmountCny: ownershipInput.paidAmountCny ?? null,
            purchaseDate: ownershipInput.purchaseDate ? new Date(ownershipInput.purchaseDate) : null,
            store: ownershipInput.store ?? null,
            editionName: ownershipInput.editionName ?? null,
            region: ownershipInput.region ?? null,
            purchaseChannel: ownershipInput.purchaseChannel ?? null,
            orderNumber: ownershipInput.orderNumber ?? null,
            ownershipStatus: "ACTIVE"
          }
        });
        ownershipId = ownership.id;
        if (ownershipInput.acquisitionType === "PURCHASED" && ownershipInput.paidAmountCny == null) {
          warnings.push("Steam 等外部数据源不提供实际支付金额，请稍后在持有版本中补全");
        }
      } else {
        const wishFields = validatedWishInput ?? {};
        // 在事务内读取已有愿望，按“未提供保留 / null 清空 / 提供新值”合并后校验最终组合。
        const existingWish = await tx.gameWish.findUnique({ where: { gameId: game.id } });
        const mergedTargetPrice =
          wishFields.targetPrice !== undefined
            ? wishFields.targetPrice
            : existingWish?.targetPrice ?? null;
        const mergedTargetCurrency =
          wishFields.targetCurrency !== undefined
            ? wishFields.targetCurrency
            : existingWish?.targetCurrency ?? null;
        if (!isWishPriceCurrencyPairValid(mergedTargetPrice, mergedTargetCurrency)) {
          throw gameError("INVALID_INPUT", "目标价格与币种必须同时填写或同时清空");
        }

        const wish = await tx.gameWish.upsert({
          where: { gameId: game.id },
          create: {
            gameId: game.id,
            desiredPlatform: wishFields.desiredPlatform ?? null,
            priority: wishFields.priority ?? "MEDIUM",
            targetPrice: mergedTargetPrice,
            targetCurrency: mergedTargetCurrency,
            notes: wishFields.notes ?? null
          },
          update: {
            ...(wishFields.desiredPlatform !== undefined
              ? { desiredPlatform: wishFields.desiredPlatform }
              : {}),
            ...(wishFields.priority !== undefined
              ? { priority: wishFields.priority }
              : {}),
            ...(wishFields.targetPrice !== undefined
              ? { targetPrice: wishFields.targetPrice }
              : {}),
            ...(wishFields.targetCurrency !== undefined
              ? { targetCurrency: wishFields.targetCurrency }
              : {}),
            ...(wishFields.notes !== undefined
              ? { notes: wishFields.notes }
              : {})
          }
        });
        wishId = wish.id;
      }

      return { game, ownershipId, wishId };
    });

    // 4. 封面缓存（事务外，避免网络调用占住事务）
    let coverDownloaded = false;
    if (coverUrl) {
      try {
        const { cacheGameCover } = await import("@/lib/game-metadata/image-cache");
        const cached = await cacheGameCover(result.game.id, coverUrl);
        if (cached.ok) {
          coverDownloaded = true;
          await db.game.update({
            where: { id: result.game.id },
            data: { coverImage: cached.thumbnailPath, imageSyncedAt: new Date() }
          });
        }
      } catch {
        // 封面失败不阻断导入
      }
    }

    const game = await db.game.findUniqueOrThrow({
      where: { id: result.game.id },
      include: {
        ownerships: { where: { deletedAt: null }, include: { addOns: { include: { refunds: { where: { deletedAt: null } } } } } },
        wish: true,
        externalLinks: true
      }
    });

    const ownership = result.ownershipId
      ? toGameOwnershipDTO(
          game.ownerships.find((o) => o.id === result.ownershipId)!,
          (game.ownerships.find((o) => o.id === result.ownershipId)?.addOns ?? []) as never[]
        )
      : undefined;

    const wish = result.wishId ? toGameWishDTO(game.wish as never) : undefined;

    return {
      game: toGameDTO(
        game as never,
        game.ownerships as never,
        game.wish as never,
        game.externalLinks as never
      ),
      ownership,
      wish,
      coverDownloaded,
      warnings
    };
  }

  return { classify, classifyMany, importCandidate };
}
