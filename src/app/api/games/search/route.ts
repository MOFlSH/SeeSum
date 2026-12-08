import { NextResponse } from "next/server";
import { GameMetadataService } from "@/lib/game-metadata/service";

/**
 * GET /api/games/search?q=...&platform=...&limit=...
 * 搜索外部数据源（Steam / RAWG / IGDB），返回归一化候选列表
 * 参见 PRD 6.10 搜索与候选合并流程
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") ?? "";
    const platform = searchParams.get("platform") ?? undefined;
    const region = searchParams.get("region") ?? undefined;
    const limit = Number(searchParams.get("limit") ?? "20");

    if (!query || query.trim().length < 2) {
      return NextResponse.json({
        candidates: [],
        errors: [],
        sources: []
      });
    }

    const result = await GameMetadataService.search({
      query,
      platform,
      region,
      limit: Number.isFinite(limit) ? limit : 20
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
