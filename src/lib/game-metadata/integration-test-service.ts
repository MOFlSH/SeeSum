/**
 * 外部数据源连接测试（PRD 6.14.6）
 *
 * 测试连接策略：
 *   Steam：如果有 Web API Key + SteamID64，调用 GetOwnedGames；只有 Key 时调用 ISteamUser/GetPlayerSummaries（需要 SteamID）或仅标记已配置
 *   RAWG：请求 /api/games?search=zelda&page_size=1
 *   IGDB：先刷新 Twitch token，再请求 /v4/games limit 1
 *
 * 返回统一错误类型：
 *   CONFIG_MISSING / UNAUTHORIZED / RATE_LIMITED / NETWORK_TIMEOUT / PROVIDER_UNAVAILABLE / INVALID_RESPONSE
 */

import { getGameMetadataConfig } from "./config";
import { GameIntegrationConfigService, type IntegrationProvider, type TestResult } from "./integration-config-service";

const TEST_TIMEOUT_MS = 8000;

async function withTimeout<T>(fn: () => Promise<T>, ms = TEST_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fn();
  } finally {
    clearTimeout(timer);
  }
}

function classifyHttpError(status: number): TestResult {
  if (status === 401 || status === 403) {
    return { ok: false, status: "invalid", errorType: "UNAUTHORIZED", errorMessage: "API Key 无效或已过期" };
  }
  if (status === 429) {
    return { ok: false, status: "failed", errorType: "RATE_LIMITED", errorMessage: "被限流，请稍后重试" };
  }
  if (status >= 500) {
    return { ok: false, status: "failed", errorType: "PROVIDER_UNAVAILABLE", errorMessage: "数据源暂时不可用" };
  }
  return { ok: false, status: "failed", errorType: "INVALID_RESPONSE", errorMessage: `响应异常 (HTTP ${status})` };
}

function classifyException(e: any): TestResult {
  if (e?.name === "AbortError") {
    return { ok: false, status: "failed", errorType: "NETWORK_TIMEOUT", errorMessage: "请求超时" };
  }
  return { ok: false, status: "failed", errorType: "PROVIDER_UNAVAILABLE", errorMessage: "网络错误或数据源不可用" };
}

async function testSteam(): Promise<TestResult> {
  const config = await getGameMetadataConfig();
  if (!config.steamWebApiKey) {
    return { ok: false, status: "missing", errorType: "CONFIG_MISSING", errorMessage: "未配置 Steam Web API Key" };
  }

  // 如果有 SteamID64，调用 GetOwnedGames 做完整测试
  if (config.defaultSteamId64) {
    try {
      const url = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
      url.searchParams.set("key", config.steamWebApiKey);
      url.searchParams.set("steamid", config.defaultSteamId64);
      url.searchParams.set("include_appinfo", "0");
      url.searchParams.set("include_played_free_games", "0");

      const result = await withTimeout(async () => {
        const res = await fetch(url);
        if (!res.ok) throw classifyHttpError(res.status);
        const data = await res.json();
        // response.games 可能因隐私设置为空，但只要请求成功就视为 Key 有效
        if (!data?.response) throw classifyHttpError(500);
        return data;
      });

      // 即使 games 为空（隐私设置），只要 response 存在就视为 Key 有效
      void result;
      return { ok: true, status: "ok" };
    } catch (e: any) {
      // 如果是已经分类好的 TestResult，直接返回
      if (e?.status && e?.errorType) return e as TestResult;
      return classifyException(e);
    }
  }

  // 只有 Key 没有 SteamID：调用 ISteamUser/GetPlayerSummaries 需要 SteamID，
  // 这里改为只做轻量校验：调用 GetSchemaForGame 接口验证 Key 有效性
  try {
    const url = new URL("https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/");
    url.searchParams.set("key", config.steamWebApiKey);
    url.searchParams.set("vanityurl", "test");

    await withTimeout(async () => {
      const res = await fetch(url);
      if (!res.ok) throw classifyHttpError(res.status);
      const data = await res.json();
      // response.success=42 表示 vanity URL 未找到，但 Key 是有效的
      // response.success=1 表示找到了，Key 也有效
      // 401/403 会抛错
      if (!data?.response) throw classifyHttpError(500);
    });

    return { ok: true, status: "ok" };
  } catch (e: any) {
    if (e?.status && e?.errorType) return e as TestResult;
    return classifyException(e);
  }
}

async function testRawg(): Promise<TestResult> {
  const config = await getGameMetadataConfig();
  if (!config.rawgApiKey) {
    return { ok: false, status: "missing", errorType: "CONFIG_MISSING", errorMessage: "未配置 RAWG API Key" };
  }

  try {
    const url = new URL("https://api.rawg.io/api/games");
    url.searchParams.set("key", config.rawgApiKey);
    url.searchParams.set("search", "zelda");
    url.searchParams.set("page_size", "1");

    await withTimeout(async () => {
      const res = await fetch(url);
      if (!res.ok) throw classifyHttpError(res.status);
      const data = await res.json();
      if (!data || !Array.isArray(data.results)) throw classifyHttpError(500);
    });

    return { ok: true, status: "ok" };
  } catch (e: any) {
    if (e?.status && e?.errorType) return e as TestResult;
    return classifyException(e);
  }
}

async function testIgdb(): Promise<TestResult> {
  const config = await getGameMetadataConfig();
  if (!config.igdbClientId || !config.igdbClientSecret) {
    return {
      ok: false,
      status: "missing",
      errorType: "CONFIG_MISSING",
      errorMessage: "未配置 IGDB Client ID / Secret（必须成对填写）"
    };
  }

  // 1. 先刷新 token
  try {
    const tokenUrl = new URL("https://id.twitch.tv/oauth2/token");
    tokenUrl.searchParams.set("client_id", config.igdbClientId);
    tokenUrl.searchParams.set("client_secret", config.igdbClientSecret);
    tokenUrl.searchParams.set("grant_type", "client_credentials");

    const tokenResult = await withTimeout(async () => {
      const res = await fetch(tokenUrl, { method: "POST" });
      if (!res.ok) throw classifyHttpError(res.status);
      const data = await res.json();
      if (!data?.access_token) throw classifyHttpError(500);
      return data as { access_token: string; expires_in?: number };
    });

    // 持久化 token
    const expiresIn = tokenResult.expires_in ?? 3600;
    await GameIntegrationConfigService.saveIgdbToken(tokenResult.access_token, expiresIn);

    // 2. 用 token 请求 IGDB 验证可用性
    await withTimeout(async () => {
      const res = await fetch("https://api.igdb.com/v4/games", {
        method: "POST",
        headers: {
          "Client-ID": config.igdbClientId!,
          Authorization: `Bearer ${tokenResult.access_token}`,
          "Content-Type": "text/plain"
        },
        body: "fields id,name; limit 1;"
      });
      if (!res.ok) throw classifyHttpError(res.status);
      const data = await res.json();
      if (!Array.isArray(data)) throw classifyHttpError(500);
    });

    return { ok: true, status: "ok" };
  } catch (e: any) {
    if (e?.status && e?.errorType) return e as TestResult;
    return classifyException(e);
  }
}

export const IntegrationTestService = {
  async test(provider: IntegrationProvider): Promise<TestResult> {
    let result: TestResult;
    switch (provider) {
      case "steam":
        result = await testSteam();
        break;
      case "rawg":
        result = await testRawg();
        break;
      case "igdb":
        result = await testIgdb();
        break;
      default:
        result = { ok: false, status: "failed", errorType: "INVALID_RESPONSE", errorMessage: "未知数据源" };
    }

    // 持久化测试结果
    await GameIntegrationConfigService.updateTestResult(provider, result);
    return result;
  }
};
