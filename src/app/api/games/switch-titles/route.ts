import { NextResponse } from "next/server";
import {
  buildSwitchTitleIndex,
  getSwitchTitleIndexStatus,
  searchSwitchTitles
} from "@/lib/game-metadata/switch-title-index";

/**
 * GET /api/games/switch-titles?q=...
 * 不带 q 返回索引状态；带 q 在本地索引中按名称搜索 Title ID。
 *
 * POST /api/games/switch-titles
 * 下载 TitleDB 并重建索引（首次约 42 MB，之后缓存 7 天）。
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  try {
    if (!query) {
      return NextResponse.json(await getSwitchTitleIndexStatus());
    }
    if (query.length < 2) {
      return NextResponse.json({ ready: true, building: false, results: [] });
    }
    return NextResponse.json(await searchSwitchTitles(query));
  } catch (error) {
    const message = error instanceof Error ? error.message : "标题索引暂不可用";
    return NextResponse.json({ error: message, code: "INDEX_UNAVAILABLE" }, { status: 500 });
  }
}

export async function POST() {
  try {
    return NextResponse.json(await buildSwitchTitleIndex());
  } catch (error) {
    const message = error instanceof Error ? error.message : "标题索引建立失败";
    return NextResponse.json({ error: message, code: "INDEX_BUILD_FAILED" }, { status: 502 });
  }
}