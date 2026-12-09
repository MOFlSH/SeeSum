import { NextResponse } from "next/server";
import { createGameImportService, type DuplicateDecision } from "@/lib/games/import-service";
import { enrichImportSnapshot } from "@/lib/games/import-enrichment";
import { GameMetadataService } from "@/lib/game-metadata/service";
import { prisma } from "@/lib/prisma";
import { toGameErrorResponse } from "@/lib/games/errors";

const importService = createGameImportService(prisma);

/**
 * POST /api/games/import-candidate
 * 导入外部候选为本地游戏（Task 12）。
 *
 * 请求体：
 *   {
 *     destination: "ownership" | "wishlist",
 *     candidateSnapshot: ImportCandidateSnapshot,
 *     ownershipInput?: { platform, mediaFormat, acquisitionType, paidAmountCny, purchaseDate, store, ... },
 *     wishInput?: { priority, targetPrice, targetCurrency, ... },
 *     duplicateDecision?: { action: "create_separate" } | { action: "use_existing", targetGameId: string }
 *   }
 *
 * 重复分类（不自动写入）：
 *   - NEW_GAME                → 直接导入
 *   - ADD_OWNERSHIP           → 直接导入（复用档案，追加持有版本）
 *   - EXACT_OWNERSHIP_EXISTS  → 409（同平台版本已存在）
 *   - POSSIBLE_DUPLICATE      → 409 + matches，前端确认后带结构化决策重试
 *
 * 契约：外部候选绝不包含游玩时长；元数据同步不覆盖评分/游玩状态/备注；
 * 付费购入缺少实际支付金额时返回 warnings 提示补全，绝不虚构价格。
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "请求体必须是合法 JSON", code: "INVALID_INPUT" }, { status: 400 });
    }

    const { destination, candidateSnapshot, ownershipInput, wishInput } = body ?? {};
    const rawDecision = body?.duplicateDecision;
    let duplicateDecision: DuplicateDecision | undefined;
    if (rawDecision !== undefined) {
      if (rawDecision?.action === "create_separate") {
        duplicateDecision = { action: "create_separate" };
      } else if (rawDecision?.action === "use_existing" && typeof rawDecision.targetGameId === "string" && rawDecision.targetGameId.trim()) {
        duplicateDecision = { action: "use_existing", targetGameId: rawDecision.targetGameId.trim() };
      } else {
        return NextResponse.json({ error: "duplicateDecision 不合法", code: "INVALID_INPUT" }, { status: 400 });
      }
    }

    if (!candidateSnapshot?.title || !candidateSnapshot?.source || !candidateSnapshot?.externalId) {
      return NextResponse.json(
        { error: "candidateSnapshot 必须包含 title / source / externalId", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    if (destination !== "ownership" && destination !== "wishlist") {
      return NextResponse.json(
        { error: "destination 必须是 ownership 或 wishlist", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    // 搜索候选只有年份和标题，写入前用 provider 详情补齐简介、精确发售日等字段。
    // 详情抓取失败时按原快照继续导入，不阻断写入。
    const enrichedSnapshot = await enrichImportSnapshot(
      candidateSnapshot,
      (source, externalId) => GameMetadataService.getDetails(source, externalId)
    );

    const { klass, matches } = await importService.classify(enrichedSnapshot);
    if (klass === "EXACT_OWNERSHIP_EXISTS") {
      return NextResponse.json(
        { error: "该游戏在同一平台已存在持有版本", code: "EXACT_OWNERSHIP_EXISTS", duplicate: true },
        { status: 409 }
      );
    }
    if (klass === "POSSIBLE_DUPLICATE" && !duplicateDecision) {
      return NextResponse.json(
        {
          error: "疑似重复游戏，需要用户确认",
          code: "POSSIBLE_DUPLICATE",
          duplicate: true,
          matches
        },
        { status: 409 }
      );
    }

    const result = await importService.importCandidate({
      destination,
      candidateSnapshot: enrichedSnapshot,
      ownershipInput,
      wishInput,
      duplicateDecision
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
