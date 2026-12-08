import { NextResponse } from "next/server";
import { getGameMetadataConfig } from "@/lib/game-metadata/config";
import { GameIntegrationConfigService } from "@/lib/game-metadata/integration-config-service";

/**
 * POST /api/settings/game-integrations/igdb/refresh-token
 * 手动刷新 IGDB token，成功后记录 expiresAt
 * 参见 PRD 6.14.6
 *
 * 浏览器拿不到 Client Secret 和 Access Token
 */
export async function POST() {
  try {
    const config = await getGameMetadataConfig();
    if (!config.igdbClientId || !config.igdbClientSecret) {
      return NextResponse.json(
        { error: "未配置 IGDB Client ID / Secret", status: "missing" },
        { status: 400 }
      );
    }

    // 清除旧 token
    await GameIntegrationConfigService.clearIgdbToken();

    const url = new URL("https://id.twitch.tv/oauth2/token");
    url.searchParams.set("client_id", config.igdbClientId);
    url.searchParams.set("client_secret", config.igdbClientSecret);
    url.searchParams.set("grant_type", "client_credentials");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, { method: "POST", signal: controller.signal });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return NextResponse.json(
            { error: "Client ID 或 Client Secret 无效", status: "invalid" },
            { status: 401 }
          );
        }
        return NextResponse.json(
          { error: `Twitch OAuth 请求失败 (HTTP ${res.status})`, status: "failed" },
          { status: 502 }
        );
      }

      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) {
        return NextResponse.json(
          { error: "Twitch OAuth 响应缺少 access_token", status: "failed" },
          { status: 502 }
        );
      }

      const expiresIn = data.expires_in ?? 3600;
      await GameIntegrationConfigService.saveIgdbToken(data.access_token, expiresIn);

      const expiresAt = new Date(Date.now() + expiresIn * 1000);
      return NextResponse.json({
        ok: true,
        expiresAt: expiresAt.toISOString()
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (error: any) {
    if (error?.name === "AbortError") {
      return NextResponse.json(
        { error: "Twitch OAuth 请求超时", status: "failed" },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Internal Server Error", status: "failed" },
      { status: 500 }
    );
  }
}
