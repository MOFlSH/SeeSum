import { NextResponse } from "next/server";
import { getGameMetadataConfig, isSteamOwnedImportAvailable } from "@/lib/game-metadata/config";

/**
 * POST /api/games/import/steam-owned
 * 通过 Steam Web API GetOwnedGames 导入用户已拥有的游戏
 * 参见 PRD 6.14 Steam 调用策略
 *
 * 请求体：
 *   { steamId?: string }
 *
 * 需要 STEAM_WEB_API_KEY（环境变量或设置页配置）
 * steamId 可选：如果不传，使用设置页保存的默认 SteamID64
 * 只能导入 Steam 平台，mediaFormat 默认为 Digital
 * 游玩时长可写入 playtimeMinutes
 * 购买价格、购买日期通常拿不到，必须让用户补充
 *
 * 隐私设置导致拿不到数据时，不视为错误，只显示解释
 */

type SteamOwnedGame = {
  appid: number;
  name: string;
  playtime_forever: number; // 分钟
  img_icon_url?: string;
  img_logo_url?: string;
  rtime_last_played?: number;
};

type SteamGetOwnedGamesResponse = {
  response: {
    game_count?: number;
    games?: SteamOwnedGame[];
  };
};

const STEAM_API_TIMEOUT_MS = 8000;

export async function POST(request: Request) {
  try {
    const config = await getGameMetadataConfig();
    if (!isSteamOwnedImportAvailable(config)) {
      return NextResponse.json(
        { error: "未配置 Steam Web API Key，无法导入 Steam 库" },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    // 优先使用请求体中的 steamId，否则使用默认 SteamID64
    const steamId = String(body.steamId ?? "").trim() || config.defaultSteamId64 || "";
    if (!steamId) {
      return NextResponse.json(
        { error: "缺少 steamId 参数，且未配置默认 SteamID64" },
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
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return NextResponse.json(
            { error: "Steam Web API Key 无效或已过期" },
            { status: 401 }
          );
        }
        return NextResponse.json(
          { error: `Steam Web API 请求失败：${res.status}` },
          { status: 502 }
        );
      }

      const data = (await res.json()) as SteamGetOwnedGamesResponse;
      if (!data?.response?.games) {
        // 隐私设置导致拿不到数据，不视为错误
        return NextResponse.json({
          games: [],
          message: "Steam 个人资料或游戏库为空，请检查 SteamID 是否正确，以及 Steam 隐私设置是否允许公开游戏库"
        });
      }

      const games = data.response.games.map((g) => ({
        source: "steam" as const,
        externalId: String(g.appid),
        title: g.name,
        playtimeMinutes: g.playtime_forever ?? 0,
        lastPlayedAt: g.rtime_last_played ? new Date(g.rtime_last_played * 1000).toISOString() : null,
        coverUrl: g.img_logo_url
          ? `https://cdn.akamai.steamstatic.com/steam/apps/${g.appid}/header.jpg`
          : null,
        storeUrl: `https://store.steampowered.com/app/${g.appid}`
      }));

      return NextResponse.json({
        games,
        gameCount: data.response.game_count ?? games.length,
        message: null
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (error: any) {
    if (error?.name === "AbortError") {
      return NextResponse.json(
        { error: "Steam Web API 请求超时" },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
