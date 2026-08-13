import { NextResponse } from "next/server";
import { getGameMetadataConfig, isSteamOwnedImportAvailable } from "@/lib/game-metadata/config";
import { createGameImportService } from "@/lib/games/import-service";
import { applySteamImport, buildSteamImportPreview, type SteamOwnedRawRow } from "@/lib/games/steam-import";
import { toGameErrorResponse } from "@/lib/games/errors";
import { prisma } from "@/lib/prisma";

const importService = createGameImportService(prisma);

/**
 * Steam 库导入（Task 13）：
 * - POST /api/games/import/steam-owned → 只读预览（规范化 + 分类），不写库
 * - PUT  /api/games/import/steam-owned → 单事务应用选中的预览行
 *
 * 契约：
 * - 上游可能返回 playtime_forever / rtime_last_played，但预览只解构
 *   appid / name / img_icon_url，响应绝不包含时间字段。
 * - Steam 不提供实际支付金额与购买日期：导入时 paidAmountCny 保持 null，
 *   由 UI 提示用户补全，绝不虚构价格。
 */

type SteamGetOwnedGamesResponse = {
  response: {
    game_count?: number;
    games?: SteamOwnedRawRow[];
  };
};

const STEAM_API_TIMEOUT_MS = 8000;

export async function POST(request: Request) {
  try {
    const config = await getGameMetadataConfig();
    if (!isSteamOwnedImportAvailable(config)) {
      return NextResponse.json(
        { error: "未配置 Steam Web API Key，无法导入 Steam 库", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const steamId = String(body.steamId ?? "").trim() || config.defaultSteamId64 || "";
    if (!steamId) {
      return NextResponse.json(
        { error: "缺少 steamId 参数，且未配置默认 SteamID64", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const url = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
    url.searchParams.set("key", config.steamWebApiKey!);
    url.searchParams.set("steamid", steamId);
    url.searchParams.set("include_appinfo", "1");
    url.searchParams.set("include_played_free_games", "1");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), STEAM_API_TIMEOUT_MS);
    let data: SteamGetOwnedGamesResponse;
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return NextResponse.json(
            { error: "Steam Web API Key 无效或已过期", code: "STEAM_AUTH_FAILED" },
            { status: 401 }
          );
        }
        return NextResponse.json(
          { error: `Steam Web API 请求失败：${res.status}`, code: "STEAM_API_ERROR" },
          { status: 502 }
        );
      }
      data = (await res.json()) as SteamGetOwnedGamesResponse;
    } finally {
      clearTimeout(timer);
    }

    const rawRows = data?.response?.games ?? [];
    if (rawRows.length === 0) {
      // 隐私设置导致拿不到数据，不视为错误
      return NextResponse.json({
        preview: { rows: [], counts: { NEW_GAME: 0, ADD_OWNERSHIP: 0, POSSIBLE_DUPLICATE: 0, EXACT_OWNERSHIP_EXISTS: 0 }, warnings: [] },
        message: "Steam 个人资料或游戏库为空，请检查 SteamID 是否正确，以及 Steam 隐私设置是否允许公开游戏库"
      });
    }

    const preview = await buildSteamImportPreview(rawRows, prisma, importService);
    return NextResponse.json({ preview });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      return NextResponse.json({ error: "Steam Web API 请求超时", code: "STEAM_TIMEOUT" }, { status: 504 });
    }
    return toGameErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const rows = Array.isArray(body?.rows) ? body.rows : [];
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "请选择要导入的 Steam 游戏", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const validRows = rows.filter(
      (row: { appid?: unknown; title?: unknown; klass?: unknown }) =>
        typeof row?.appid === "number" &&
        typeof row?.title === "string" &&
        (row.klass === "NEW_GAME" || row.klass === "ADD_OWNERSHIP")
    );
    if (validRows.length === 0) {
      return NextResponse.json(
        { error: "没有可导入的条目（仅 NEW_GAME / ADD_OWNERSHIP 可导入）", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const result = await applySteamImport(prisma, { rows: validRows });
    return NextResponse.json(result);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
