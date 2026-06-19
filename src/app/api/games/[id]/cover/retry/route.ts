import { NextResponse } from "next/server";
import { GameService } from "@/lib/game-service";

/**
 * POST /api/games/[id]/cover/retry
 * 重试从外部 URL 下载封面到本地
 * 参见 PRD 6.12 图片下载与安全
 *
 * 用于图片下载失败后用户手动重试
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const result = await GameService.retryCoverDownload(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    const status = error.message === "GAME_NOT_FOUND" ? 404 : 500;
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status }
    );
  }
}
