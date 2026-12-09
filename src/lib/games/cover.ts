import type { GameDatabase } from "@/lib/games/database";

/**
 * 封面重试（替代旧 GameService.retryCoverDownload，Task 13）。
 * 从档案保存的外部封面 URL 重新下载封面到本地，不覆盖档案其他元数据。
 */
export async function retryGameCoverDownload(
  db: GameDatabase,
  gameId: string
): Promise<{ ok: boolean; error?: string }> {
  const game = await db.game.findFirst({
    where: { id: gameId, deletedAt: null },
    select: { id: true, externalCoverUrl: true }
  });
  if (!game) {
    return { ok: false, error: "游戏档案不存在" };
  }
  if (!game.externalCoverUrl) {
    return { ok: false, error: "没有可重试的外部封面 URL" };
  }

  try {
    const { cacheGameCover } = await import("@/lib/game-metadata/image-cache");
    const result = await cacheGameCover(game.id, game.externalCoverUrl);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    await db.game.update({
      where: { id: gameId },
      data: {
        coverImage: result.thumbnailPath,
        imageSyncedAt: new Date()
      }
    });
    return { ok: true };
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : "封面下载失败" };
  }
}

export type GameCoverUpdateResult =
  | { ok: true; coverImage: string }
  | { ok: false; error: string; status?: 400 | 404 | 413 };

/** 保存用户上传的封面文件；下载失败或格式不支持时保留原封面。 */
export async function updateGameCoverFromUpload(
  db: GameDatabase,
  gameId: string,
  bytes: Buffer,
  contentType: string
): Promise<GameCoverUpdateResult> {
  const game = await db.game.findFirst({ where: { id: gameId, deletedAt: null }, select: { id: true } });
  if (!game) return { ok: false, error: "游戏档案不存在", status: 404 };

  const { cacheGameCoverBytes } = await import("@/lib/game-metadata/image-cache");
  const cached = await cacheGameCoverBytes(game.id, bytes, contentType);
  if (!cached.ok) return { ok: false, error: cached.error };

  await db.game.update({
    where: { id: gameId },
    data: { coverImage: cached.thumbnailPath, imageSyncedAt: new Date() }
  });
  return { ok: true, coverImage: cached.thumbnailPath };
}

/**
 * 将刮削候选图下载到本地并设为封面。
 * 同时记录 externalCoverUrl，方便源图失效时重试。
 */
export async function updateGameCoverFromUrl(
  db: GameDatabase,
  gameId: string,
  sourceUrl: string
): Promise<GameCoverUpdateResult> {
  const game = await db.game.findFirst({ where: { id: gameId, deletedAt: null }, select: { id: true } });
  if (!game) return { ok: false, error: "游戏档案不存在", status: 404 };

  const { cacheGameCover } = await import("@/lib/game-metadata/image-cache");
  const cached = await cacheGameCover(game.id, sourceUrl);
  if (!cached.ok) return { ok: false, error: cached.error };

  await db.game.update({
    where: { id: gameId },
    data: {
      coverImage: cached.thumbnailPath,
      externalCoverUrl: sourceUrl,
      imageSyncedAt: new Date()
    }
  });
  return { ok: true, coverImage: cached.thumbnailPath };
}
