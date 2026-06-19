import { NextResponse } from "next/server";
import { GameService } from "@/lib/game-service";
import { GameMetadataService } from "@/lib/game-metadata/service";

/**
 * POST /api/games/[id]/sync-metadata
 * 从外部数据源刷新游戏元数据
 * 参见 PRD 6.15 缓存、限流与重试
 *
 * 用户手动编辑过的字段永远不被外部刷新覆盖
 * 只刷新 description / developer / publisher / releaseDate / genres
 *
 * 请求体（可选）：
 *   { source?: string, externalId?: string }
 * 不传则从 GameExternalLink 表读取最近一条
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));

    // 读取游戏当前 externalLinks
    const game = await GameService.getById(id);
    if (!game) {
      return NextResponse.json({ error: "GAME_NOT_FOUND" }, { status: 404 });
    }

    let source = body.source;
    let externalId = body.externalId;

    // 未指定则取最近一条 externalLink
    if ((!source || !externalId) && game.externalLinks && game.externalLinks.length > 0) {
      const link = game.externalLinks[0];
      source = link.source;
      externalId = link.externalId ?? undefined;
    }

    if (!source || !externalId) {
      return NextResponse.json(
        { error: "没有可刷新的外部数据源" },
        { status: 400 }
      );
    }

    const candidate = await GameMetadataService.getDetails(source, externalId);
    if (!candidate) {
      return NextResponse.json(
        { error: "外部数据源暂时不可用或未找到该游戏" },
        { status: 502 }
      );
    }

    const updated = await GameService.syncMetadata(id, candidate);
    return NextResponse.json({ game: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
