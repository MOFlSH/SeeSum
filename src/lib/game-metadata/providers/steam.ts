/**
 * Steam Provider - Steam Store 搜索
 *
 * 参见 PRD 6.14 Steam 调用策略
 * v1 使用 Steam Store 候选搜索 + app details，作为默认体验。
 * 不做 Steam 账号库同步（需要 Steam Web API Key + SteamID，且受隐私限制）。
 *
 * Steam Store 搜索接口（非正式）：
 *   https://store.steampowered.com/api/storesearch?term={query}&l=schinese&cc=cn
 * Steam App Details：
 *   https://store.steampowered.com/api/appdetails?appids={appid}&l=schinese
 */

import type {
  GameMetadataProvider,
  GameSearchParams,
  NormalizedGameCandidate
} from "../types";

const STEAM_SEARCH_TIMEOUT_MS = 6000;
const STEAM_DETAILS_TIMEOUT_MS = 6000;

type SteamStoreSearchItem = {
  id: number;
  name: string;
  tiny_image?: string;
  header_image?: string;
  release_date?: string;
  release_date_unix?: number;
  price?: { final: number; currency: string; initial: number };
  platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
};

type SteamStoreSearchResponse = {
  total: number;
  items: SteamStoreSearchItem[];
};

type SteamAppDetailsSuccess = {
  success: boolean;
  data?: {
    name: string;
    steam_appid: number;
    header_image?: string;
    capsule_image?: string;
    background?: string;
    background_raw?: string;
    screenshots?: { id: number; path_thumbnail?: string; path_full?: string }[];
    developers?: string[];
    publishers?: string[];
    release_date?: { date: string; coming_soon: boolean };
    genres?: { id: string; description: string }[];
    short_description?: string;
    detailed_description?: string;
    platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
    website?: string;
  };
};

function withTimeout(signal?: AbortSignal, ms = STEAM_SEARCH_TIMEOUT_MS): { signal: AbortSignal; timer: NodeJS.Timeout } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  if (signal) {
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return { signal: controller.signal, timer };
}

function steamImageUrl(id: number, tiny?: string): string | null {
  if (tiny) return tiny;
  return `https://cdn.akamai.steamstatic.com/steam/apps/${id}/header.jpg`;
}

function mapSteamItemToCandidate(item: SteamStoreSearchItem): NormalizedGameCandidate {
  const platforms: string[] = ["Steam"];
  if (item.platforms) {
    if (item.platforms.windows) platforms.push("PC (Windows)");
    if (item.platforms.mac) platforms.push("macOS");
    if (item.platforms.linux) platforms.push("Linux");
  }

  let releaseDate: string | null = null;
  if (item.release_date) {
    const d = new Date(item.release_date);
    if (!Number.isNaN(d.getTime())) releaseDate = d.toISOString();
  } else if (item.release_date_unix) {
    const d = new Date(item.release_date_unix * 1000);
    if (!Number.isNaN(d.getTime())) releaseDate = d.toISOString();
  }

  return {
    source: "steam",
    externalId: String(item.id),
    title: item.name,
    releaseDate,
    platforms,
    genres: [],
    developers: [],
    publishers: [],
    coverUrl: steamImageUrl(item.id, item.tiny_image),
    heroUrl: item.header_image ? item.header_image : null,
    images: item.header_image ? [{ url: item.header_image, kind: "backdrop" }] : undefined,
    storeUrl: `https://store.steampowered.com/app/${item.id}`,
    description: null,
    score: 0,
    raw: { id: item.id, name: item.name, releaseDate }
  };
}

export const steamProvider: GameMetadataProvider = {
  source: "steam",
  async enabled() {
    // Steam Store 搜索不需要 API Key（PRD 6.8）
    return true;
  },

  async search(params: GameSearchParams): Promise<NormalizedGameCandidate[]> {
    const query = params.query?.trim();
    if (!query || query.length < 2) return [];

    const limit = Math.min(params.limit ?? 10, 15);
    const url = new URL("https://store.steampowered.com/api/storesearch");
    url.searchParams.set("term", query);
    url.searchParams.set("l", "schinese");
    url.searchParams.set("cc", "cn");
    url.searchParams.set("count", String(limit));

    const { signal, timer } = withTimeout(params.signal, STEAM_SEARCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) return [];
      const data = (await res.json()) as SteamStoreSearchResponse;
      if (!data || !Array.isArray(data.items)) return [];
      return data.items.slice(0, limit).map(mapSteamItemToCandidate);
    } catch {
      // 失败返回空数组，不阻断其它数据源
      return [];
    } finally {
      clearTimeout(timer);
    }
  },

  async getDetails(externalId: string): Promise<NormalizedGameCandidate | null> {
    const url = new URL("https://store.steampowered.com/api/appdetails");
    url.searchParams.set("appids", externalId);
    url.searchParams.set("l", "schinese");

    const { signal, timer } = withTimeout(undefined, STEAM_DETAILS_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) return null;
      const data = (await res.json()) as Record<string, SteamAppDetailsSuccess>;
      const entry = data?.[externalId];
      if (!entry?.success || !entry.data) return null;
      const d = entry.data;

      const platforms = ["Steam"];
      if (d.platforms) {
        if (d.platforms.windows) platforms.push("PC (Windows)");
        if (d.platforms.mac) platforms.push("macOS");
        if (d.platforms.linux) platforms.push("Linux");
      }

      let releaseDate: string | null = null;
      if (d.release_date?.date) {
        const parsed = new Date(d.release_date.date);
        if (!Number.isNaN(parsed.getTime())) releaseDate = parsed.toISOString();
      }

      const detailImages: NonNullable<NormalizedGameCandidate["images"]> = [];
      const pushImage = (url: string | undefined | null, kind: NonNullable<NormalizedGameCandidate["images"]>[number]["kind"]) => {
        if (url && !detailImages.some((image) => image.url === url)) detailImages.push({ url, kind });
      };
      pushImage(d.capsule_image, "cover");
      pushImage(d.header_image, "backdrop");
      pushImage(d.background_raw ?? d.background, "backdrop");
      for (const shot of d.screenshots ?? []) pushImage(shot.path_full, "screenshot");

      return {
        source: "steam",
        externalId: String(d.steam_appid),
        title: d.name,
        releaseDate,
        platforms,
        genres: (d.genres ?? []).map((g) => g.description).filter(Boolean),
        developers: d.developers ?? [],
        publishers: d.publishers ?? [],
        coverUrl: d.header_image ?? null,
        heroUrl: d.background ?? null,
        images: detailImages.length > 0 ? detailImages : undefined,
        storeUrl: d.website ?? `https://store.steampowered.com/app/${d.steam_appid}`,
        description: d.short_description ?? null,
        score: 0,
        raw: {
          steam_appid: d.steam_appid,
          name: d.name,
          release_date: d.release_date,
          genres: (d.genres ?? []).map((g) => g.description)
        }
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
};
