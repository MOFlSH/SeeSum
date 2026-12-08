/**
 * 游戏元数据 - 标题归一化、候选评分与合并
 *
 * 参见 PRD 6.10 搜索与候选合并流程
 */

import type { GameMetadataSource, NormalizedGameCandidate, GameSearchParams } from "./types";

/**
 * 标题归一化（PRD 6.10）
 *
 * - 转小写
 * - 去除 ® ™ : - — _ 等符号
 * - 去除 edition / deluxe / remastered / goty 等版本词
 * - 保留中文 / 日文 / 英文，不强行翻译
 */
export function normalizeTitle(title: string): string {
  if (!title) return "";
  let s = title.toLowerCase().trim();

  // 去除常见符号
  s = s.replace(/[®™©]/g, "");
  s = s.replace(/[:\-—_·•・]/g, " ");

  // 去除版本词（前后边界）
  const versionWords = [
    "edition",
    "deluxe",
    "ultimate",
    "standard",
    "collector",
    "remastered",
    "remaster",
    "goty",
    "game of the year",
    "definitive",
    "complete",
    "complete edition",
    "digital deluxe",
    "premium",
    "bundle",
    "expansion",
    "dlc",
    "season pass"
  ];
  for (const word of versionWords) {
    s = s.replace(new RegExp(`\\b${word}\\b`, "g"), " ");
  }

  // 折叠多余空白
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

/**
 * 提取发售年份
 */
export function extractYear(releaseDate?: string | null): number | null {
  if (!releaseDate) return null;
  const date = new Date(releaseDate);
  if (Number.isNaN(date.getTime())) return null;
  return date.getFullYear();
}

/**
 * 平台归一化：把外部平台名映射到 SeeSum 平台枚举
 */
const PLATFORM_ALIASES: Record<string, string> = {
  pc: "Steam",
  steam: "Steam",
  "nintendo switch": "Switch",
  switch: "Switch",
  nswitch: "Switch",
  "nintendo switch 2": "Switch",
  playstation: "PS5",
  "playstation 5": "PS5",
  ps5: "PS5",
  "playstation 4": "PS4",
  ps4: "PS4",
  "playstation 3": "PS4",
  ps3: "PS4",
  xbox: "Xbox",
  "xbox series": "Xbox",
  "xbox series x": "Xbox",
  "xbox series s": "Xbox",
  "xbox one": "Xbox",
  "xbox 360": "Xbox",
  epic: "Epic",
  "epic games": "Epic",
  gog: "GOG",
  "app store": "AppStore",
  ios: "AppStore",
  mac: "AppStore",
  android: "AppStore"
};

export function normalizePlatform(name: string): string {
  const key = name.toLowerCase().trim();
  return PLATFORM_ALIASES[key] ?? name;
}

/**
 * 候选评分（PRD 6.10）
 *
 * - 标题完全匹配 +50
 * - 标题包含 query +25
 * - 平台匹配 +20
 * - 有封面 +8
 * - 有发售日期 +6
 * - 有开发商 / 发行商 +6
 */
export function scoreCandidate(candidate: NormalizedGameCandidate, params: GameSearchParams): number {
  let score = 0;
  const query = (params.query ?? "").toLowerCase().trim();
  const normalizedQuery = normalizeTitle(params.query ?? "");
  const normalizedTitle = normalizeTitle(candidate.title);

  if (normalizedQuery && normalizedTitle === normalizedQuery) {
    score += 50;
  } else if (normalizedTitle.includes(normalizedQuery) && normalizedQuery) {
    score += 25;
  } else if (query && candidate.title.toLowerCase().includes(query)) {
    score += 25;
  }

  if (params.platform && candidate.platforms.some((p) => normalizePlatform(p) === params.platform)) {
    score += 20;
  }

  if (candidate.coverUrl) score += 8;
  if (candidate.releaseDate) score += 6;
  if (candidate.developers.length > 0 || candidate.publishers.length > 0) score += 6;

  return score;
}

/**
 * 候选去重与合并（PRD 6.10）
 *
 * - 强匹配：同一 source + externalId
 * - 中匹配：标题归一化一致 + 发售年份一致 + 平台交集非空
 * - 弱匹配：标题相似度高，但年份或平台不明确，保留为独立候选
 */
export function mergeCandidates(candidates: NormalizedGameCandidate[]): NormalizedGameCandidate[] {
  const merged: NormalizedGameCandidate[] = [];
  const used = new Set<number>();

  for (let i = 0; i < candidates.length; i++) {
    if (used.has(i)) continue;
    const current = { ...candidates[i] };
    used.add(i);

    for (let j = i + 1; j < candidates.length; j++) {
      if (used.has(j)) continue;
      const other = candidates[j];

      // 强匹配：同 source + 同 externalId
      if (current.source === other.source && current.externalId === other.externalId) {
        current.platforms = Array.from(new Set([...current.platforms, ...other.platforms]));
        current.genres = Array.from(new Set([...current.genres, ...other.genres]));
        current.developers = Array.from(new Set([...current.developers, ...other.developers]));
        current.publishers = Array.from(new Set([...current.publishers, ...other.publishers]));
        if (!current.coverUrl && other.coverUrl) current.coverUrl = other.coverUrl;
        if (!current.heroUrl && other.heroUrl) current.heroUrl = other.heroUrl;
        if (!current.description && other.description) current.description = other.description;
        if (!current.originalTitle && other.originalTitle) current.originalTitle = other.originalTitle;
        if (!current.releaseDate && other.releaseDate) current.releaseDate = other.releaseDate;
        if (!current.storeUrl && other.storeUrl) current.storeUrl = other.storeUrl;
        // 取较高分
        current.score = Math.max(current.score, other.score);
        used.add(j);
        continue;
      }

      // 中匹配：标题归一化一致 + 发售年份一致 + 平台交集非空
      const sameTitle = normalizeTitle(current.title) === normalizeTitle(other.title);
      const sameYear = extractYear(current.releaseDate) === extractYear(other.releaseDate) && extractYear(current.releaseDate) !== null;
      const platformIntersect = current.platforms.some((p) => other.platforms.includes(p));
      if (sameTitle && sameYear && platformIntersect) {
        // 合并到当前，但保留各自 source/externalId（不同数据源）
        // 这里不合并 source/externalId，因为后续保存需要分别记录
        current.platforms = Array.from(new Set([...current.platforms, ...other.platforms]));
        current.genres = Array.from(new Set([...current.genres, ...other.genres]));
        current.developers = Array.from(new Set([...current.developers, ...other.developers]));
        current.publishers = Array.from(new Set([...current.publishers, ...other.publishers]));
        if (!current.coverUrl && other.coverUrl) current.coverUrl = other.coverUrl;
        if (!current.heroUrl && other.heroUrl) current.heroUrl = other.heroUrl;
        if (!current.description && other.description) current.description = other.description;
        if (!current.originalTitle && other.originalTitle) current.originalTitle = other.originalTitle;
        current.score = Math.max(current.score, other.score);
        used.add(j);
      }
    }

    merged.push(current);
  }

  return merged;
}

/**
 * 按评分降序排序，并截断到 limit
 */
export function rankCandidates(candidates: NormalizedGameCandidate[], limit?: number): NormalizedGameCandidate[] {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  return limit ? sorted.slice(0, limit) : sorted;
}

/**
 * 数据源优先级（PRD 6.10）
 * indienova 是内置中文多平台来源，Steam 适配 Steam 平台，
 * IGDB / RAWG 适配多平台
 */
export function sourcePriority(source: GameMetadataSource, platform?: string): number {
  if (source === "steam" && platform === "Steam") return 3;
  if (source === "indienova") return 2;
  if (source === "igdb") return 2;
  if (source === "rawg") return 2;
  if (source === "steam") return 1;
  return 0;
}
