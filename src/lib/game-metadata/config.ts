/**
 * 游戏元数据外部数据源 - 配置
 *
 * 参见 PRD 6.13 / 6.14.5
 * 配置读取优先级：UI 保存的配置 > .env.local > 空
 *
 * 同步版本 getGameMetadataConfigFromEnv() 仅读取环境变量，用于不能 await 的场景。
 * 异步版本 getGameMetadataConfig() 优先读取 UI 配置，回落到环境变量。
 */

import { GameIntegrationConfigService } from "./integration-config-service";

export type GameMetadataConfig = {
  /** Steam Web API Key（可选，用于导入已拥有游戏） */
  steamWebApiKey: string | null;
  /** 默认 SteamID64（用于 Steam 库导入） */
  defaultSteamId64: string | null;
  /** RAWG API Key */
  rawgApiKey: string | null;
  /** IGDB Twitch Client ID */
  igdbClientId: string | null;
  /** IGDB Twitch Client Secret */
  igdbClientSecret: string | null;
};

/**
 * 从 process.env 读取配置（同步，仅环境变量）
 * 用于不能 await 的场景或作为兜底
 */
export function getGameMetadataConfigFromEnv(): GameMetadataConfig {
  return {
    steamWebApiKey: process.env.STEAM_WEB_API_KEY?.trim() || null,
    defaultSteamId64: null, // SteamID 仅在 UI 配置
    rawgApiKey: process.env.RAWG_API_KEY?.trim() || null,
    igdbClientId: process.env.IGDB_CLIENT_ID?.trim() || null,
    igdbClientSecret: process.env.IGDB_CLIENT_SECRET?.trim() || null
  };
}

/**
 * 读取完整配置（异步，UI 优先 > env > 空）
 * 服务端调用，不会泄漏到浏览器
 */
export async function getGameMetadataConfig(): Promise<GameMetadataConfig> {
  return GameIntegrationConfigService.getConfig();
}

/**
 * 读取默认 SteamID64
 */
export async function getDefaultSteamId64(): Promise<string | null> {
  return GameIntegrationConfigService.getDefaultSteamId64();
}

/**
 * Steam Store 搜索不需要 API Key（PRD 6.8）
 * 但 Steam Web API GetOwnedGames 需要 Key
 */
export function isSteamStoreSearchAvailable(): boolean {
  // Steam Store 搜索使用公开 storefront/appdetails 接口
  return true;
}

export function isSteamOwnedImportAvailable(config?: GameMetadataConfig | null): boolean {
  const c = config ?? getGameMetadataConfigFromEnv();
  return !!c.steamWebApiKey;
}

export function isRawgAvailable(config?: GameMetadataConfig | null): boolean {
  const c = config ?? getGameMetadataConfigFromEnv();
  return !!c.rawgApiKey;
}

export function isIgdbAvailable(config?: GameMetadataConfig | null): boolean {
  const c = config ?? getGameMetadataConfigFromEnv();
  return !!(c.igdbClientId && c.igdbClientSecret);
}
