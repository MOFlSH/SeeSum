import { NextResponse } from "next/server";
import { gameCatalogService } from "@/lib/games/catalog-service";
import { retryGameCoverDownload } from "@/lib/games/cover";
import { gameError, toGameErrorResponse } from "@/lib/games/errors";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/games/[id]/cover/retry
 * 重试从外部 URL 下载封面到本地（PRD 6.12）。
 * 封面下载失败不阻断档案保存；本端点供用户手动重试。
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const game = await gameCatalogService.getById(id);
    if (!game) throw gameError("GAME_NOT_FOUND");

    const result = await retryGameCoverDownload(prisma, id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, code: "INVALID_INPUT" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
