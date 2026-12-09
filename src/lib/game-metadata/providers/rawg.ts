/**
 * RAWG Provider - 多平台游戏搜索
 *
 * 参见 PRD 6.14 RAWG 调用策略
 * 需要 RAWG_API_KEY，用户在 .env.local 配置后启用。
 *
 * 调用：
 *   GET https://api.rawg.io/api/games?key={KEY}&search={query}&page_size=10
 *   GET https://api.rawg.io/api/games/{id}?key={KEY}
 */

import { getGameMetadataConfig, isRawgAvailable } from "../config";
import type {
  GameMetadataProvider,
  GameSearchParams,
  NormalizedGameCandidate
} from "../types";

const RAWG_TIMEOUT_MS = 6000;

type RawgGame = {
  id: number;
  name: string;
  released?: string | null;
  background_image?: string | null;
  platforms?: { platform: { id: number; name: string; slug: string } }[];
  genres?: { id: number; name: string; slug: string }[];
  stores?: { store: { id: number; name: string; slug: string } }[];
  playtime?: number;
  short_screenshots?: { id: number; image: string }[];
};

type RawgSearchResponse = {
  count: number;
  results: RawgGame[];
};

type RawgDetailResponse = RawgGame & {
  description_raw?: string;
  description?: string;
  developers?: { id: number; name: string }[];
  publishers?: { id: number; name: string }[];
  website?: string;
  background_image_additional?: string;
};

function buildImageCandidates(game: RawgGame, additional?: string | null): NormalizedGameCandidate["images"] {
  const images: NonNullable<NormalizedGameCandidate["images"]> = [];
  if (game.background_image) images.push({ url: game.background_image, kind: "backdrop" });
  if (additional && additional !== game.background_image) images.push({ url: additional, kind: "backdrop" });
  for (const shot of game.short_screenshots ?? []) {
    if (shot.image) images.push({ url: shot.image, kind: "screenshot" });
  }
  return images.length > 0 ? images : undefined;
}

function mapRawgGameToCandidate(game: RawgGame): NormalizedGameCandidate {
  return {
    source: "rawg",
    externalId: String(game.id),
    title: game.name,
    releaseDate: game.released ?? null,
    platforms: (game.platforms ?? []).map((p) => p.platform.name),
    genres: (game.genres ?? []).map((g) => g.name),
    developers: [],
    publishers: [],
    coverUrl: game.background_image ?? null,
    heroUrl: game.background_image ?? null,
    images: buildImageCandidates(game),
    storeUrl: null,
    description: null,
    score: 0,
    raw: {
      id: game.id,
      name: game.name,
      released: game.released,
      platforms: (game.platforms ?? []).map((p) => p.platform.name),
      genres: (game.genres ?? []).map((g) => g.name)
    }
  };
}

export const rawgProvider: GameMetadataProvider = {
  source: "rawg",
  async enabled() {
    const config = await getGameMetadataConfig();
    return isRawgAvailable(config);
  },

  async search(params: GameSearchParams): Promise<NormalizedGameCandidate[]> {
    const config = await getGameMetadataConfig();
    if (!config.rawgApiKey) return [];

    const query = params.query?.trim();
    if (!query || query.length < 2) return [];

    const limit = Math.min(params.limit ?? 10, 15);
    const url = new URL("https://api.rawg.io/api/games");
    url.searchParams.set("key", config.rawgApiKey);
    url.searchParams.set("search", query);
    url.searchParams.set("page_size", String(limit));
    url.searchParams.set("search_exact", "true");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RAWG_TIMEOUT_MS);
    if (params.signal) {
      params.signal.addEventListener("abort", () => controller.abort(), { once: true });
    }
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return [];
      const data = (await res.json()) as RawgSearchResponse;
      if (!data || !Array.isArray(data.results)) return [];
      return data.results.slice(0, limit).map(mapRawgGameToCandidate);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  },

  async getDetails(externalId: string): Promise<NormalizedGameCandidate | null> {
    const config = await getGameMetadataConfig();
    if (!config.rawgApiKey) return null;

    const url = new URL(`https://api.rawg.io/api/games/${externalId}`);
    url.searchParams.set("key", config.rawgApiKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RAWG_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const d = (await res.json()) as RawgDetailResponse;
      if (!d || !d.id) return null;

      const base = mapRawgGameToCandidate(d);
      return {
        ...base,
        developers: (d.developers ?? []).map((x) => x.name),
        publishers: (d.publishers ?? []).map((x) => x.name),
        description: d.description_raw ?? d.description ?? null,
        storeUrl: d.website ?? null,
        heroUrl: d.background_image_additional ?? d.background_image ?? null,
        images: buildImageCandidates(d, d.background_image_additional),
        raw: {
          id: d.id,
          name: d.name,
          released: d.released,
          platforms: (d.platforms ?? []).map((p) => p.platform.name),
          genres: (d.genres ?? []).map((g) => g.name),
          developers: (d.developers ?? []).map((x) => x.name),
          publishers: (d.publishers ?? []).map((x) => x.name)
        }
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
};
