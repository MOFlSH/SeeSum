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
