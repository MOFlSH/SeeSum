/**
 * Nlib Provider - Nintendo Switch 元数据（按 Title ID）
 *
 * nlib（https://api.nlib.cc）只提供 Title ID 查询，没有按名称搜索的接口，
 * 因此 search() 恒为空；刮削入口是 /api/games/lookup 按 TID 直接拉详情。
 *
 * 调用：
 *   GET {base}/nx/{TID}?lang=en
 *
 * 补充说明：
 * - JSON 里的 icon/banner/screens 是动态 JPEG 接口，返回 http://，
 *   这里统一升级为 https://，避免页面出现混合内容。
 * - nlib 只收录基础游戏（base），update 版 TID = 基础游戏 + 0x800，
 *   因此 normalizeNlibTitleId 会把 update TID 还原为基础游戏 TID；
 *   DLC 版 TID 无法与基础游戏 TID 区分，会由接口返回 404。
 * - 实测 lang=zh 的简介普遍为空，lang=en 覆盖最好，默认使用 en。
 */

import type {
  GameImageCandidate,
  GameMetadataProvider,
  GameSearchParams,
  NormalizedGameCandidate
} from "../types";

export type NlibGame = {
  id?: string;
  name?: string;
  description?: string | null;
  publisher?: string | null;
  releaseDate?: string | null;
  developer?: string | null;
  category?: string[] | null;
  numberOfPlayers?: number | null;
  ratingContent?: string[] | null;
  languages?: string[] | null;
  type?: string | null;
  region?: string | null;
  isDemo?: boolean | null;
  icon?: string | null;
  banner?: string | null;
  screens?: { count?: number; screenshots?: string[] | null } | null;
};

type FetchImpl = typeof fetch;

export type NlibProviderOptions = {
  fetchImpl?: FetchImpl;
  baseUrl?: string;
  lang?: string;
};

const DEFAULT_BASE_URL = "https://api.nlib.cc";
const DEFAULT_LANG = "en";
const TIMEOUT_MS = 6000;
const MAX_SCREENSHOTS = 5;

/** nlib 服务地址；可通过 NLIB_API_BASE 指向镜像。 */
export function getNlibBaseUrl(): string {
  return (process.env.NLIB_API_BASE?.trim() || DEFAULT_BASE_URL).replace(/\/$/, "");
}

/**
 * 校验并归一化 Switch Title ID。
 * - 接受大小写、空格与连字符；
 * - update 版（末三位为 800）还原为基础游戏 TID；
 * - 其余非 16 位十六进制输入返回 null。
 */
export function normalizeNlibTitleId(value: string | null | undefined): string | null {
  const compact = (value ?? "").trim().replace(/[\s-]/g, "").toUpperCase();
  if (!/^[0-9A-F]{16}$/.test(compact)) return null;
  return compact.endsWith("800") ? `${compact.slice(0, 13)}000` : compact;
}

function upgradeToHttps(url: string): string {
  return url.replace(/^http:\/\//i, "https://");
}

function withSize(url: string, suffix: string): string {
  const upgraded = upgradeToHttps(url.trim());
  return upgraded.replace(/\/$/, "") + suffix;
}

function buildIconUrl(game: NlibGame, tid: string, baseUrl: string): string | null {
  if (game.icon) return withSize(game.icon, "/1024");
  return `${baseUrl}/nx/${tid}/icon/1024`;
}

function buildBannerUrl(game: NlibGame, tid: string, baseUrl: string): string | null {
  if (game.banner) return withSize(game.banner, "/1280/720");
  return `${baseUrl}/nx/${tid}/banner/1280/720`;
}

function buildImages(
  game: NlibGame,
  tid: string,
  baseUrl: string
): GameImageCandidate[] {
  const images: GameImageCandidate[] = [];
  const coverUrl = buildIconUrl(game, tid, baseUrl);
  const heroUrl = buildBannerUrl(game, tid, baseUrl);
  if (coverUrl) images.push({ url: coverUrl, kind: "cover" });
  if (heroUrl) images.push({ url: heroUrl, kind: "backdrop" });
  const screenshots = (game.screens?.screenshots ?? []).filter(Boolean).slice(0, MAX_SCREENSHOTS);
  for (const screenshot of screenshots) {
    images.push({ url: upgradeToHttps(screenshot), kind: "screenshot" });
  }
  return images;
}

export function mapNlibGameToCandidate(
  game: NlibGame,
  tid: string,
  baseUrl = DEFAULT_BASE_URL
): NormalizedGameCandidate | null {
  const title = typeof game.name === "string" ? game.name.trim() : "";
  if (!title) return null;

  const genres = Array.isArray(game.category)
    ? game.category.filter((genre): genre is string => typeof genre === "string" && genre.trim() !== "")
    : [];
  const publisher = typeof game.publisher === "string" ? game.publisher.trim() : "";
  const developer = typeof game.developer === "string" ? game.developer.trim() : "";
  const description = typeof game.description === "string" ? game.description.trim() : "";
  const coverUrl = buildIconUrl(game, tid, baseUrl);
  const heroUrl = buildBannerUrl(game, tid, baseUrl);

  return {
    source: "nlib",
    externalId: tid,
    title,
    releaseDate: game.releaseDate?.trim() || null,
    platforms: ["Switch"],
    genres,
    developers: developer ? [developer] : [],
    publishers: publisher ? [publisher] : [],
    coverUrl,
    heroUrl,
    images: buildImages(game, tid, baseUrl),
    storeUrl: null,
    description: description || null,
    score: 0,
    raw: {
      id: tid,
      name: title,
      publisher: publisher || null,
      releaseDate: game.releaseDate ?? null,
      type: game.type ?? null,
      region: game.region ?? null,
      numberOfPlayers: game.numberOfPlayers ?? null,
      ratingContent: game.ratingContent ?? [],
      languages: game.languages ?? []
    }
  };
}

export function createNlibProvider(options: NlibProviderOptions = {}): GameMetadataProvider {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = (options.baseUrl ?? getNlibBaseUrl()).trim().replace(/\/$/, "") || DEFAULT_BASE_URL;
  const lang = options.lang?.trim() || DEFAULT_LANG;

  return {
    source: "nlib",

    async enabled() {
      return true;
    },

    /** nlib 没有名称搜索，只能按 Title ID 查询。 */
    async search(_params: GameSearchParams): Promise<NormalizedGameCandidate[]> {
      return [];
    },

    async getDetails(externalId: string): Promise<NormalizedGameCandidate | null> {
      const tid = normalizeNlibTitleId(externalId);
      if (!tid) return null;

      const url = new URL(`${baseUrl}/nx/${tid}`);
      url.searchParams.set("lang", lang);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetchImpl(url, { signal: controller.signal });
        if (!res.ok) return null;
        const data = (await res.json()) as NlibGame | null;
        if (!data) return null;
        return mapNlibGameToCandidate(data, tid, baseUrl);
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }
  };
}

export const nlibProvider = createNlibProvider();