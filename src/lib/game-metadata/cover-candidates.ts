/**
 * 游戏封面刮削候选
 *
 * 从已保存的外部档案链接和标题搜索结果中收集可用图片，
 * 供「获取刮削图片 / 选择刮削图片」使用。只返回安全的 http(s) 图片 URL，
 * 不写数据库；用户确认后再走封面保存接口下载到本地。
 */

import { prisma } from "@/lib/prisma";
import { isSafeImageUrl } from "./image-safety";
import { normalizeTitle } from "./normalize";
import { GameMetadataService } from "./service";
import type { GameImageKind, NormalizedGameCandidate } from "./types";

export type GameCoverCandidate = {
  url: string;
  kind: GameImageKind;
  source: string;
  externalId: string;
  title: string;
};

const MAX_CANDIDATES = 30;
const MAX_IMAGES_PER_CANDIDATE = 6;
const MAX_LINKED_SOURCES = 3;
const MAX_ENRICHED_CANDIDATES = 2;

/** 归一化后进一步去掉中英文标点与空白，便于比较中文标题。 */
function compactTitle(title: string): string {
  return normalizeTitle(title).replace(/[\s:：\-—_·•・,，.。!！?？'"“”‘’()（）[\]【】]/g, "");
}

/** 允许出现在标题末尾的版本词；其它额外词一律视为不同作品（如 Hades' Star）。 */
const EDITION_SUFFIXES = new Set([
  "重制版",
  "复刻版",
  "高清版",
  "高清重制版",
  "终极版",
  "豪华版",
  "完全版",
  "年度版",
  "特别版",
  "典藏版",
  "数字版",
  "决定版",
  "增强版",
  "移植版",
  "新版",
  "3d",
  "hd",
  "vr",
  "uhd"
]);

/** 末尾只多出版本词（如「重制版」）可以匹配；续作或其它作品名不能。 */
function isShortEditionSuffix(base: string, longer: string): boolean {
  if (!longer.startsWith(base)) return false;
  return EDITION_SUFFIXES.has(longer.slice(base.length).toLowerCase());
}

/**
 * 标题匹配：归一化后相等，或只在末尾多出很短的版本词。
 * 搜索候选可能返回续作或同系列作品，不能把所有图片都当成本作封面；
 * 宁可不展示某个数据源的图片，也不把续作封面混进来。
 */
export function isLikelySameGame(gameTitle: string, candidateTitle: string): boolean {
  const game = compactTitle(gameTitle);
  const candidate = compactTitle(candidateTitle);
  if (!game || !candidate) return false;
  if (game === candidate) return true;
  if (game.length >= 4 && isShortEditionSuffix(game, candidate)) return true;
  if (candidate.length >= 4 && isShortEditionSuffix(candidate, game)) return true;
  return false;
}

function candidateImages(candidate: NormalizedGameCandidate): Array<{ url: string; kind: GameImageKind }> {
  const images = candidate.images ?? [];
  if (images.length > 0) return images;
  // 兼容只返回 coverUrl / heroUrl 的数据源。
  const fallback: Array<{ url: string; kind: GameImageKind }> = [];
  if (candidate.coverUrl) fallback.push({ url: candidate.coverUrl, kind: "cover" });
  if (candidate.heroUrl && candidate.heroUrl !== candidate.coverUrl) {
    fallback.push({ url: candidate.heroUrl, kind: "backdrop" });
  }
  return fallback;
}

function collectInto(
  seen: Set<string>,
  target: GameCoverCandidate[],
  candidate: NormalizedGameCandidate,
  matchedTitle: string
) {
  let added = 0;
  for (const image of candidateImages(candidate)) {
    if (added >= MAX_IMAGES_PER_CANDIDATE || target.length >= MAX_CANDIDATES) break;
    if (!isSafeImageUrl(image.url) || seen.has(image.url)) continue;
    seen.add(image.url);
    target.push({
      url: image.url,
      kind: image.kind,
      source: candidate.source,
      externalId: candidate.externalId,
      title: matchedTitle
    });
    added += 1;
  }
}

export async function listGameCoverCandidates(gameId: string): Promise<GameCoverCandidate[]> {
  const game = await prisma.game.findFirst({
    where: { id: gameId, deletedAt: null },
    select: {
      id: true,
      title: true,
      originalTitle: true,
      externalLinks: { select: { source: true, externalId: true } }
    }
  });
  if (!game) return [];

  const candidates: GameCoverCandidate[] = [];
  const seen = new Set<string>();

  // 1. 已保存的外部链接最可靠：直接拉取详情，拿到完整图片集。
  const links = game.externalLinks
    .filter((link): link is { source: string; externalId: string } => Boolean(link.externalId))
    .slice(0, MAX_LINKED_SOURCES);
  const details = await Promise.allSettled(
    links.map((link) => GameMetadataService.getDetails(link.source, link.externalId))
  );
  for (const result of details) {
    if (result.status === "fulfilled" && result.value) {
      collectInto(seen, candidates, result.value, result.value.title);
    }
  }

  // 2. 标题搜索补充其它数据源的图片；只保留看起来是同一款游戏的候选。
  const searchTitles = [game.title, game.originalTitle]
    .map((value) => value?.trim() ?? "")
    .filter((value, index, all) => value.length >= 2 && all.indexOf(value) === index)
    .slice(0, 2);
  const searches = await Promise.allSettled(
    searchTitles.map((query) => GameMetadataService.search({ query, limit: 10 }))
  );
  const ranked = searches
    .flatMap((result) => (result.status === "fulfilled" ? result.value.candidates : []))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const matched = ranked.filter((candidate) =>
    searchTitles.some(
      (title) =>
        isLikelySameGame(title, candidate.title) ||
        (candidate.originalTitle ? isLikelySameGame(title, candidate.originalTitle) : false)
    )
  );

  // 3. 对最匹配的搜索候选再拉一次详情，补齐横图、截图等搜索结果里没有的字段。
  const linkedKeys = new Set(links.map((link) => `${link.source}|${link.externalId}`));
  const enrichTargets: NormalizedGameCandidate[] = [];
  for (const candidate of matched) {
    const key = `${candidate.source}|${candidate.externalId}`;
    if (linkedKeys.has(key) || enrichTargets.some((item) => `${item.source}|${item.externalId}` === key)) continue;
    enrichTargets.push(candidate);
    if (enrichTargets.length >= MAX_ENRICHED_CANDIDATES) break;
  }
  const enriched = await Promise.allSettled(
    enrichTargets.map((candidate) => GameMetadataService.getDetails(candidate.source, candidate.externalId))
  );
  for (const result of enriched) {
    if (result.status === "fulfilled" && result.value) {
      collectInto(seen, candidates, result.value, result.value.title);
    }
  }

  // 4. 最后补充搜索结果本身携带的图片。
  for (const candidate of matched) {
    if (candidates.length >= MAX_CANDIDATES) break;
    collectInto(seen, candidates, candidate, candidate.title);
  }

  return candidates;
}