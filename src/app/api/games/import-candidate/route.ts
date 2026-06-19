import { NextResponse } from "next/server";
import { GameService } from "@/lib/game-service";

/**
 * POST /api/games/import-candidate
 * 导入外部候选为本地游戏
 * 参见 PRD 6.11 保存候选与本地识别
 *
 * 请求体：
 *   {
 *     source: "steam" | "rawg" | "igdb",
 *     externalId: string,
 *     candidateSnapshot: NormalizedGameCandidate,
 *     userInput: {
 *       platform, mediaFormat, price, purchaseDate, store, region, status,
 *       purchaseChannel, orderNumber, currency
 *     },
 *     skipDuplicateCheck?: boolean
 *   }
 *
 * 重复检测：
 *   1. 强匹配：source + externalId 已存在 → 返回 409
 *   2. 弱匹配：title + platform + mediaFormat 已存在 → 返回 409 并附上弱匹配列表
 *   用户可在前端选择"继续保存"，此时传 skipDuplicateCheck: true
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { source, externalId, candidateSnapshot, userInput, skipDuplicateCheck } = body;

    if (!source || !externalId || !candidateSnapshot || !userInput) {
      return NextResponse.json(
        { error: "缺少必要参数：source / externalId / candidateSnapshot / userInput" },
        { status: 400 }
      );
    }

    if (!userInput.platform || !userInput.mediaFormat || !userInput.status) {
      return NextResponse.json(
        { error: "userInput 必须包含 platform / mediaFormat / status" },
        { status: 400 }
      );
    }

    // 重复检测
    if (!skipDuplicateCheck) {
      const duplicate = await GameService.checkDuplicate({
        source,
        externalId,
        title: candidateSnapshot.title,
        platform: userInput.platform,
        mediaFormat: userInput.mediaFormat
      });

      if (duplicate.strongMatch) {
        return NextResponse.json(
          {
            error: "这个游戏可能已录入（同数据源同 externalId 已存在）",
            duplicate: true,
            strongMatch: true,
            weakMatches: duplicate.weakMatches
          },
          { status: 409 }
        );
      }

      if (duplicate.weakMatches.length > 0) {
        return NextResponse.json(
          {
            error: "这个游戏可能已录入（同标题同平台同载体已存在）",
            duplicate: true,
            strongMatch: false,
            weakMatches: duplicate.weakMatches
          },
          { status: 409 }
        );
      }
    }

    const result = await GameService.importCandidate({
      source,
      externalId,
      candidateSnapshot,
      userInput
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
