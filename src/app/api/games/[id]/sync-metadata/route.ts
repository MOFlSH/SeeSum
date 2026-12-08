import { NextResponse } from "next/server";
import { gameCatalogService } from "@/lib/games/catalog-service";
import { GameMetadataService } from "@/lib/game-metadata/service";
import { toGameErrorResponse } from "@/lib/games/errors";

/**
 * POST /api/games/[id]/sync-metadata
 * 从外部数据源刷新游戏元数据（PRD 6.5 / 12.2）。
 * 元数据同步绝不覆盖评分、游玩状态、备注与消费数据。
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));

    const game = await gameCatalogService.getById(id);
    if (!game) {
      return NextResponse.json({ error: "游戏档案不存在", code: "GAME_NOT_FOUND" }, { status: 404 });
    }

    let source = body.source;
    let externalId = body.externalId;

    if ((!source || !externalId) && game.externalLinks.length > 0) {
      const link = game.externalLinks.find((item) => item.externalId) ?? game.externalLinks[0];
      source = link.source;
      externalId = link.externalId ?? undefined;
    }

    if (!source || !externalId) {
      return NextResponse.json({ error: "没有可刷新的外部数据源", code: "INVALID_INPUT" }, { status: 400 });
    }

    const normalized = await GameMetadataService.getDetails(source, externalId);
    if (!normalized) {
      return NextResponse.json(
        { error: "外部数据源暂时不可用或未找到该游戏", code: "INTERNAL_ERROR" },
        { status: 502 }
      );
    }

    // NormalizedGameCandidate -> 目录服务候选（数组字段取首项、类型拼接）
    const candidate = {
      title: normalized.title,
      originalTitle: normalized.originalTitle ?? null,
      description: normalized.description ?? null,
      coverImage: normalized.coverUrl ?? null,
      heroImage: normalized.heroUrl ?? null,
      developer: normalized.developers[0] ?? null,
      publisher: normalized.publishers[0] ?? null,
      releaseDate: normalized.releaseDate ?? null,
      genres: normalized.genres.length > 0 ? normalized.genres.join(", ") : null,
      externalLinks: [
        { source: normalized.source, externalId: normalized.externalId, url: normalized.storeUrl ?? null }
      ]
    };

    const updated = await gameCatalogService.syncMetadata(id, candidate);
    return NextResponse.json({ game: updated });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
