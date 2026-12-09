import { NextResponse } from "next/server";
import { listGameCoverCandidates } from "@/lib/game-metadata/cover-candidates";

/**
 * GET /api/games/[id]/cover/candidates
 * 收集已链接数据源和标题搜索结果的封面 / 横图 / 截图，供用户选择。
 */
export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const candidates = await listGameCoverCandidates(id);
    return NextResponse.json({ candidates });
  } catch (error) {
    console.error("[games/cover/candidates] 获取刮削图片失败", error);
    return NextResponse.json({ error: "获取刮削图片失败，请稍后重试" }, { status: 500 });
  }
}