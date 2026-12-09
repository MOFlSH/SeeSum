import { NextResponse } from "next/server";
import { gameCatalogService, type GameCatalogMetadataCandidate } from "@/lib/games/catalog-service";
import { GameMetadataService } from "@/lib/game-metadata/service";
import { normalizeNlibTitleId } from "@/lib/game-metadata/providers/nlib";
import { toGameErrorResponse } from "@/lib/games/errors";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/games/[id]/scrape-nlib
 *
 * 给已有档案补 Nintendo Switch 资料（按 16 位 Title ID）。
 * 与 /sync-metadata 的区别：
 * - 不修改标题（保留用户当前标题），只补简介/开发商/发行商/发售日/类型；
 * - 写入 nlib 外部链接，后续「同步元数据」与封面刮削可直接复用；
 * - 可选把 eShop 方形图标下载为本地封面。
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const game = await gameCatalogService.getById(id);
    if (!game) {
      return NextResponse.json({ error: "游戏档案不存在", code: "GAME_NOT_FOUND" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const tid = normalizeNlibTitleId(typeof body?.tid === "string" ? body.tid : "");
    if (!tid) {
      return NextResponse.json(
        { error: "Title ID 必须是 16 位十六进制，例如 0100F2C0115B6000", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const details = await GameMetadataService.getDetails("nlib", tid);
    if (!details) {
      return NextResponse.json(
        {
          error: "未收录该 Title ID，请确认是基础游戏 ID（update / DLC 版本请填写其基础游戏 ID）",
          code: "EXTERNAL_NOT_FOUND"
        },
        { status: 404 }
      );
    }

    // 只写入实际有值的字段，避免 nlib 缺失 developer/description 时清空用户已有资料。
    const candidate: GameCatalogMetadataCandidate = {
      externalLinks: [{ source: "nlib", externalId: tid, url: null }]
    };
    const description = details.description?.trim();
    if (description) candidate.description = description;
    const developer = details.developers[0]?.trim();
    if (developer) candidate.developer = developer;
    const publisher = details.publishers[0]?.trim();
    if (publisher) candidate.publisher = publisher;
    if (details.releaseDate) candidate.releaseDate = details.releaseDate;
    if (details.genres.length > 0) candidate.genres = details.genres.join(", ");

    let updated = await gameCatalogService.syncMetadata(id, candidate);

    // 封面在事务外下载：失败不影响文字资料写入。
    let coverApplied = false;
    if (body?.applyCover === true && details.coverUrl) {
      try {
        const { cacheGameCover } = await import("@/lib/game-metadata/image-cache");
        const cached = await cacheGameCover(id, details.coverUrl);
        if (cached.ok) {
          await prisma.game.update({
            where: { id },
            data: { coverImage: cached.thumbnailPath, imageSyncedAt: new Date() }
          });
          coverApplied = true;
          updated = (await gameCatalogService.getById(id)) ?? updated;
        }
      } catch {
        // 封面失败不阻断元数据写入
      }
    }

    return NextResponse.json({ game: updated, coverApplied });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}