import { NextResponse } from "next/server";
import { GameMetadataService } from "@/lib/game-metadata/service";
import { normalizeNlibTitleId } from "@/lib/game-metadata/providers/nlib";

/**
 * GET /api/games/lookup?source=nlib&externalId={Title ID}
 *
 * 按外部 ID 直接查询元数据（目前仅 nlib）。
 * nlib 没有名称搜索，Switch 刮削通过该接口按 16 位 Title ID 拉取候选，
 * 结果与搜索候选结构一致，可继续走 /api/games/import-candidate 导入。
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const source = (searchParams.get("source") ?? "").trim();
  const externalId = (searchParams.get("externalId") ?? "").trim();

  if (source !== "nlib") {
    return NextResponse.json(
      { error: "暂只支持 source=nlib", code: "INVALID_INPUT" },
      { status: 400 }
    );
  }

  const tid = normalizeNlibTitleId(externalId);
  if (!tid) {
    return NextResponse.json(
      {
        error: "Title ID 必须是 16 位十六进制，例如 0100F2C0115B6000",
        code: "INVALID_INPUT"
      },
      { status: 400 }
    );
  }

  try {
    const candidate = await GameMetadataService.getDetails("nlib", tid);
    if (!candidate) {
      return NextResponse.json(
        {
          error: "未收录该 Title ID，请确认是基础游戏 ID（update / DLC 版本请填写其基础游戏 ID）",
          code: "NOT_FOUND"
        },
        { status: 404 }
      );
    }
    return NextResponse.json({ candidate });
  } catch {
    return NextResponse.json(
      { error: "Nintendo Switch 数据源暂时不可用，请稍后再试", code: "PROVIDER_UNAVAILABLE" },
      { status: 502 }
    );
  }
}