import type { GameDatabase } from "@/lib/games/database";
import type { GameDTO } from "@/lib/games/types";
import type { GameImportService, ImportClass } from "@/lib/games/import-service";

/**
 * Steam 库导入（Task 13）。
 *
 * 契约（PRD 12.3 / 计划 Task 13）：
 * - 上游可能返回 playtime_forever / rtime_last_played，但本模块只解构
 *   appid / name / img_icon_url，预览行与序列化输出**绝不包含任何时间字段**。
 * - Steam 不提供用户实际支付金额与购买日期：预览与导入都**不虚构价格/日期**，
 *   paidAmountCny 保持 null，由统计质量面板以 missing-paid-cny 提示补全。
 * - 预览（buildSteamImportPreview）只读不写；应用（applySteamImport）单事务写入。
 */

export type SteamOwnedRawRow = {
  appid: number;
  name: string;
  playtime_forever?: number;
  rtime_last_played?: number;
  img_icon_url?: string;
  img_logo_url?: string;
};

export type SteamPreviewRow = {
  appid: number;
  title: string;
  coverUrl: string | null;
  storeUrl: string;
  klass: ImportClass;
  existingGameId?: string | null;
};

export type SteamImportPreview = {
  rows: SteamPreviewRow[];
  counts: Record<ImportClass, number>;
  warnings: string[];
};

export type SteamImportSelection = {
  rows: Array<{ appid: number; title: string }>;
};

export type SteamImportApplyResult = {
  imported: number;
  skipped: number;
  games: GameDTO[];
};

function toStoreUrl(appid: number): string {
  return `https://store.steampowered.com/app/${appid}`;
}

function toCoverUrl(appid: number): string | null {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/header.jpg`;
}

/** 规范化一行 Steam 数据：只保留 App ID / 标题 / 封面 / 商店链接，丢弃一切时间字段。 */
export function toSteamPreviewRow(row: SteamOwnedRawRow): {
  appid: number;
  title: string;
  coverUrl: string | null;
  storeUrl: string;
} {
  return {
    appid: row.appid,
    title: row.name,
    coverUrl: toCoverUrl(row.appid),
    storeUrl: toStoreUrl(row.appid)
  };
}

/**
 * 预览：规范化所有行并逐一分类（只读）。
 * 分类复用 Task 12 的重复识别逻辑（platformHint = "Steam"）。
 */
export async function buildSteamImportPreview(
  rows: SteamOwnedRawRow[],
  db: GameDatabase,
  importService: GameImportService
): Promise<SteamImportPreview> {
  const counts: Record<ImportClass, number> = {
    NEW_GAME: 0,
    ADD_OWNERSHIP: 0,
    POSSIBLE_DUPLICATE: 0,
    EXACT_OWNERSHIP_EXISTS: 0
  };

  const normalizedRows = rows.map(toSteamPreviewRow);
  const classified = await importService.classifyMany(normalizedRows.map(normalized => ({
    source: "steam", externalId: String(normalized.appid), title: normalized.title,
    coverUrl: normalized.coverUrl, platformHint: "Steam",
  })));
  const previewRows: SteamPreviewRow[] = normalizedRows.map((normalized, index) => {
    const { klass, matches } = classified[index];
    counts[klass]++;
    return { ...normalized, klass,
      existingGameId: klass === "ADD_OWNERSHIP" || klass === "EXACT_OWNERSHIP_EXISTS" ? matches[0]?.gameId ?? null : null };
  });

  const warnings: string[] = [];
  if (rows.length > 0) {
    warnings.push("Steam 不提供实际支付金额与购买日期，导入后请在持有版本中补全");
  }

  return { rows: previewRows, counts, warnings };
}

/**
 * 应用：单事务导入选中的 Steam 行。
 * - 客户端只提交 appid / title；预览分类只用于展示，不作为写入依据。
 * - 每行在事务内重新查找非回收站外部链接和 Steam 持有版本，保证重复提交幂等。
 * - 同一请求内重复 appid 会先去重，数据库中已存在非删除 Steam 版本的行计入 skipped。
 */
export async function applySteamImport(
  db: GameDatabase,
  selection: SteamImportSelection
): Promise<SteamImportApplyResult> {
  let imported = 0;
  let skipped = 0;

  const gameIds: string[] = [];
  const uniqueRows = [...new Map(
    selection.rows.map((row) => [String(row.appid), { appid: row.appid, title: row.title.trim() }])
  ).values()];
  await db.$transaction(async (tx) => {
    for (const row of uniqueRows) {
      const appid = String(row.appid);
      // 从外部链接定位档案
      const link = await tx.gameExternalLink.findFirst({
        where: { source: "steam", externalId: appid, game: { deletedAt: null } },
        select: { gameId: true }
      });
      let gameId = link?.gameId ?? null;

      if (gameId) {
        const existingOwnership = await tx.gameOwnership.findFirst({
          where: { gameId, platform: "Steam", deletedAt: null },
          select: { id: true }
        });
        if (existingOwnership) {
          skipped += 1;
          continue;
        }
      }

      if (!gameId) {
        const game = await tx.game.create({
          data: {
            title: row.title,
            externalLinks: {
              create: {
                source: "steam",
                externalId: appid,
                url: toStoreUrl(row.appid)
              }
            }
          },
          select: { id: true }
        });
        gameId = game.id;
      } else {
        const existing = await tx.gameExternalLink.findFirst({
          where: { gameId, source: "steam", externalId: appid }
        });
        if (!existing) {
          await tx.gameExternalLink.create({
            data: { gameId, source: "steam", externalId: appid, url: toStoreUrl(row.appid) }
          });
        }
      }

      await tx.gameOwnership.create({
        data: {
          gameId,
          platform: "Steam",
          mediaFormat: "DIGITAL",
          acquisitionType: "PURCHASED",
          ownershipStatus: "ACTIVE",
          paidAmountCny: null,
          purchaseDate: null
        }
      });
      gameIds.push(gameId);
      imported += 1;
    }
  });

  const rows = gameIds.length ? await db.game.findMany({
    where: { id: { in: gameIds } },
    include: {
      ownerships: { where: { deletedAt: null }, include: { addOns: true } },
      wish: true, externalLinks: true,
    },
  }) : [];
  const { toGameDTO } = await import("@/lib/games/mappers");
  const byId = new Map(rows.map(row => [row.id, row]));
  const games = gameIds.flatMap(id => {
    const game = byId.get(id);
    return game ? [toGameDTO(game, game.ownerships, game.wish, game.externalLinks)] : [];
  });

  return { imported, skipped, games };
}
