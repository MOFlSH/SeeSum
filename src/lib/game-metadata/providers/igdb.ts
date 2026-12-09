/**
 * IGDB Provider - 高质量多平台游戏元数据
 *
 * 参见 PRD 6.14 IGDB 调用策略
 * 需要 Twitch Client ID + Client Secret，用户在 .env.local 或设置页配置后启用。
 * 必须走服务端，不能在浏览器直连。
 *
 * 调用：
 *   POST https://id.twitch.tv/oauth2/token  (换取 access token)
 *   POST https://api.igdb.com/v4/games      (搜索)
 *
 * Token 缓存：
 *   1. 优先读取 IntegrationSetting 中持久化的 token（跨进程共享）
 *   2. 内存缓存（同进程内复用）
 *   3. 都失效时重新请求 Twitch OAuth
 */

import { getGameMetadataConfig, isIgdbAvailable } from "../config";
import { GameIntegrationConfigService } from "../integration-config-service";
import type {
  GameMetadataProvider,
  GameSearchParams,
  NormalizedGameCandidate
} from "../types";

const IGDB_TIMEOUT_MS = 6000;
const IGDB_IMAGE_BASE = "https://images.igdb.com/igdb/image/upload/t_cover_big";

type IgdbToken = {
  accessToken: string;
  expiresAt: number; // 毫秒时间戳
};

type IgdbGame = {
  id: number;
  name: string;
  summary?: string;
  first_release_date?: number;
  url?: string;
  cover?: { id: number; image_id: string };
  artworks?: { id: number; image_id: string }[];
  screenshots?: { id: number; image_id: string }[];
  genres?: { id: number; name: string }[];
  platforms?: { id: number; name: string }[];
  alternative_names?: { id: number; name: string }[];
  involved_companies?: {
    id: number;
    developer: boolean;
    publisher: boolean;
    company: { id: number; name: string };
  }[];
};

// 内存级 token 缓存（每个 server 进程一份）
let cachedToken: IgdbToken | null = null;

async function fetchIgdbToken(): Promise<string | null> {
  const config = await getGameMetadataConfig();
  if (!config.igdbClientId || !config.igdbClientSecret) return null;

  // 1. 内存缓存
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.accessToken;
  }

  // 2. 持久化缓存（IntegrationSetting）
  const persisted = await GameIntegrationConfigService.readIgdbToken();
  if (persisted && persisted.expiresAt > new Date(Date.now() + 60_000)) {
    cachedToken = {
      accessToken: persisted.token,
      expiresAt: persisted.expiresAt.getTime()
    };
    return cachedToken.accessToken;
  }

  // 3. 重新请求 Twitch OAuth
  const url = new URL("https://id.twitch.tv/oauth2/token");
  url.searchParams.set("client_id", config.igdbClientId);
  url.searchParams.set("client_secret", config.igdbClientSecret);
  url.searchParams.set("grant_type", "client_credentials");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IGDB_TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: "POST", signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    const expiresIn = data.expires_in ?? 3600;
    cachedToken = {
      accessToken: data.access_token,
      expiresAt: Date.now() + expiresIn * 1000
    };
    // 持久化 token，供其它进程使用
    await GameIntegrationConfigService.saveIgdbToken(data.access_token, expiresIn);
    return cachedToken.accessToken;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function coverUrl(imageId?: string): string | null {
  return imageId ? `${IGDB_IMAGE_BASE}/${imageId}.jpg` : null;
}

/** 同一张 IGDB 图片可按用途取不同尺寸，刮削选图时给出更清晰的版本。 */
function igdbImageUrl(imageId: string, size: "t_cover_big_2x" | "t_1080p" | "t_screenshot_big"): string {
  return `https://images.igdb.com/igdb/image/upload/${size}/${imageId}.jpg`;
}

function buildImageCandidates(game: IgdbGame): NormalizedGameCandidate["images"] {
  const images: NonNullable<NormalizedGameCandidate["images"]> = [];
  if (game.cover?.image_id) {
    images.push({ url: igdbImageUrl(game.cover.image_id, "t_cover_big_2x"), kind: "cover" });
  }
  for (const artwork of game.artworks ?? []) {
    if (artwork.image_id) images.push({ url: igdbImageUrl(artwork.image_id, "t_1080p"), kind: "backdrop" });
  }
  for (const shot of game.screenshots ?? []) {
    if (shot.image_id) images.push({ url: igdbImageUrl(shot.image_id, "t_screenshot_big"), kind: "screenshot" });
  }
  return images.length > 0 ? images : undefined;
}

function mapIgdbGameToCandidate(game: IgdbGame): NormalizedGameCandidate {
  let releaseDate: string | null = null;
  if (game.first_release_date) {
    const d = new Date(game.first_release_date * 1000);
    if (!Number.isNaN(d.getTime())) releaseDate = d.toISOString();
  }

  const developers: string[] = [];
  const publishers: string[] = [];
  for (const ic of game.involved_companies ?? []) {
    if (ic.developer && ic.company?.name) developers.push(ic.company.name);
    if (ic.publisher && ic.company?.name) publishers.push(ic.company.name);
  }

  const originalTitle = game.alternative_names?.[0]?.name ?? null;

  return {
    source: "igdb",
    externalId: String(game.id),
    title: game.name,
    originalTitle,
    releaseDate,
    platforms: (game.platforms ?? []).map((p) => p.name),
    genres: (game.genres ?? []).map((g) => g.name),
    developers,
    publishers,
    coverUrl: coverUrl(game.cover?.image_id),
    heroUrl: game.artworks?.[0]?.image_id ? coverUrl(game.artworks[0].image_id) : null,
    images: buildImageCandidates(game),
    storeUrl: game.url ?? null,
    description: game.summary ?? null,
    score: 0,
    raw: {
      id: game.id,
      name: game.name,
      first_release_date: game.first_release_date,
      platforms: (game.platforms ?? []).map((p) => p.name),
      genres: (game.genres ?? []).map((g) => g.name)
    }
  };
}

async function igdbRequest(body: string, signal?: AbortSignal): Promise<IgdbGame[] | null> {
  const config = await getGameMetadataConfig();
  if (!config.igdbClientId) return null;
  const token = await fetchIgdbToken();
  if (!token) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IGDB_TIMEOUT_MS);
  if (signal) {
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  try {
    const res = await fetch("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: {
        "Client-ID": config.igdbClientId,
        Authorization: `Bearer ${token}`,
        "Content-Type": "text/plain"
      },
      body,
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = (await res.json()) as IgdbGame[];
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const igdbProvider: GameMetadataProvider = {
  source: "igdb",
  async enabled() {
    const config = await getGameMetadataConfig();
    return isIgdbAvailable(config);
  },

  async search(params: GameSearchParams): Promise<NormalizedGameCandidate[]> {
    const config = await getGameMetadataConfig();
    if (!isIgdbAvailable(config)) return [];

    const query = params.query?.trim();
    if (!query || query.length < 2) return [];

    const limit = Math.min(params.limit ?? 10, 15);
    const escapedQuery = query.replace(/"/g, '\\"');
    const fields =
      "fields name,summary,first_release_date,url,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,platforms.name,alternative_names.name,involved_companies.developer,involved_companies.publisher,involved_companies.company.name;";
    const body = `${fields} search "${escapedQuery}"; limit ${limit};`;

    const data = await igdbRequest(body, params.signal);
    if (!data) return [];
    return data.map(mapIgdbGameToCandidate);
  },

  async getDetails(externalId: string): Promise<NormalizedGameCandidate | null> {
    const config = await getGameMetadataConfig();
    if (!isIgdbAvailable(config)) return null;

    const fields =
      "fields name,summary,first_release_date,url,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,platforms.name,alternative_names.name,involved_companies.developer,involved_companies.publisher,involved_companies.company.name;";
    const body = `${fields} where id = ${Number(externalId)};`;

    const data = await igdbRequest(body);
    if (!data || data.length === 0) return null;
    return mapIgdbGameToCandidate(data[0]);
  }
};
