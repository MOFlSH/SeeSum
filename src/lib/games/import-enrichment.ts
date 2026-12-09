import type { NormalizedGameCandidate } from "@/lib/game-metadata/types";
import type { ImportCandidateSnapshot } from "@/lib/games/import-service";

/**
 * 导入候选的详情补齐。
 *
 * 搜索接口只返回轻量字段：indienova 的简介、精确发售日、开发商等只在详情页，
 * 搜索候选里的发售日只有年份（被写成 `YYYY-01-01`），Steam 搜索也没有简介。
 * 直接按搜索快照建档案，游戏就会长期停留在「暂无简介 + 01/01」的状态。
 *
 * 因此在写入前补一次 provider 详情，只填搜索快照缺失或只有年份的字段：
 * 详情失败时保持原快照，绝不阻断导入。
 */
export type GameDetailsFetcher = (
  source: string,
  externalId: string
) => Promise<NormalizedGameCandidate | null>;

/** 搜索候选只有年份时使用的占位日期（parseIndienovaSuggestions 的约定） */
const YEAR_ONLY_DATE = /^(\d{4})-01-01(?:T|$)/;

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed ? trimmed : null;
}

function firstNonEmpty(values: string[] | null | undefined): string | null {
  return nonEmpty(values?.[0]);
}

function snapshotReleaseDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  return nonEmpty(value);
}

/**
 * 保留精确日期，只在搜索快照只有年份占位时改用详情日期。
 */
function preferredReleaseDate(
  snapshot: string | null,
  details: string | null
): string | null {
  if (!details) return snapshot;
  if (!snapshot) return details;
  return YEAR_ONLY_DATE.test(snapshot) ? details : snapshot;
}

export async function enrichImportSnapshot(
  snapshot: ImportCandidateSnapshot,
  fetchDetails: GameDetailsFetcher
): Promise<ImportCandidateSnapshot> {
  let details: NormalizedGameCandidate | null = null;
  try {
    details = await fetchDetails(snapshot.source, snapshot.externalId);
  } catch {
    return snapshot;
  }
  if (!details) return snapshot;

  const genres = (details.genres ?? []).map(nonEmpty).filter((value): value is string => Boolean(value));

  return {
    ...snapshot,
    description: nonEmpty(snapshot.description) ?? nonEmpty(details.description),
    releaseDate: preferredReleaseDate(
      snapshotReleaseDate(snapshot.releaseDate),
      nonEmpty(details.releaseDate)
    ),
    originalTitle: nonEmpty(snapshot.originalTitle) ?? nonEmpty(details.originalTitle),
    developer: nonEmpty(snapshot.developer) ?? firstNonEmpty(details.developers),
    publisher: nonEmpty(snapshot.publisher) ?? firstNonEmpty(details.publishers),
    genres: nonEmpty(snapshot.genres) ?? (genres.length > 0 ? genres.join(", ") : null),
    coverUrl: nonEmpty(snapshot.coverUrl) ?? nonEmpty(details.coverUrl)
  };
}