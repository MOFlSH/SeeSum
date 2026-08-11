/**
 * 游戏库统计纯计算
 *
 * 口径：
 * - 已拥有 = 非 WISHLIST 且未软删除；
 * - 累计投入 = 本体价 + 计入成本追加内容（排除 WISHLIST）；
 * - 真实成本 = 累计投入 - 实体版卖出回收；
 * - 整体每小时成本 = Σ(有游玩时长游戏的真实成本) / Σ(对应游玩小时)，加权口径；
 * - 通关率 = (FINISHED + COMPLETED) / 已拥有游戏数。
 */
import type { GameAddOnStatisticRow, GameStatisticRow } from "./test-fixtures";
import type { DomainStatistics, MetricValue, RankingItem, SeriesPoint, StatisticsBucket, StatisticsFilters } from "./types";

type GameInput = {
  games: GameStatisticRow[];
  addOns: GameAddOnStatisticRow[];
  filters: StatisticsFilters;
  buckets: StatisticsBucket[];
  now: Date;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const PHYSICAL = new Set(["Cartridge", "Disc"]);

function isDeletedBy(game: GameStatisticRow, at: Date) {
  return game.deletedAt !== null && game.deletedAt.getTime() <= at.getTime();
}

function isOwned(game: GameStatisticRow, at: Date) {
  if (game.status === "WISHLIST") return false;
  if (isDeletedBy(game, at)) return false;
  return true;
}

function isPhysical(mediaFormat: string) {
  return PHYSICAL.has(mediaFormat);
}

/** 单游戏总投入（本体 + 计入成本追加内容） */
function gameTotalInvested(game: GameStatisticRow, addOns: GameAddOnStatisticRow[]) {
  const addOnCost = addOns
    .filter((a) => a.gameId === game.id && a.includeInCost)
    .reduce((sum, a) => sum + a.amount, 0);
  return game.price + addOnCost;
}

/** 单游戏真实成本：实体版卖出时扣除回收 */
function gameRealCost(game: GameStatisticRow, addOns: GameAddOnStatisticRow[]) {
  const total = gameTotalInvested(game, addOns);
  if (isPhysical(game.mediaFormat) && game.status === "SOLD") {
    return total - (game.soldPrice ?? 0);
  }
  return total;
}

export function buildGameStatistics(input: GameInput): DomainStatistics {
  const { games, addOns, filters, buckets, now } = input;
  const to = filters.to;
  const toEnd = new Date(to.getTime() + 86400000 - 1);

  const owned = games.filter((g) => isOwned(g, to));

  // 累计投入 / 真实成本 / 游玩时长 / 通关
  let totalInvested = 0;
  let totalRealCost = 0;
  let totalPlaytimeMinutes = 0;
  let hourlyCostNumerator = 0; // Σ 有游玩时长的真实成本
  let hourlyCostDenominator = 0; // Σ 游玩小时
  let finishedCount = 0;

  for (const game of owned) {
    const invested = gameTotalInvested(game, addOns);
    const real = gameRealCost(game, addOns);
    totalInvested += invested;
    totalRealCost += real;
    const playtimeMinutes = game.playtimeMinutes ?? 0;
    totalPlaytimeMinutes += playtimeMinutes;
    const playtimeHours = playtimeMinutes / 60;
    if (playtimeHours > 0) {
      hourlyCostNumerator += real;
      hourlyCostDenominator += playtimeHours;
    }
    if (game.status === "FINISHED" || game.status === "COMPLETED") finishedCount++;
  }

  const overallHourlyCost = hourlyCostDenominator > 0 ? hourlyCostNumerator / hourlyCostDenominator : null;

  // 期间新增投入（游戏本体与追加内容）
  const newInvestedIn = (from: Date, toDate: Date) => {
    const end = new Date(toDate.getTime() + 86400000 - 1);
    let total = 0;
    for (const game of games) {
      if (isDeletedBy(game, toDate)) continue;
      if (game.status === "WISHLIST") continue;
      if (game.purchaseDate && game.purchaseDate.getTime() >= from.getTime() && game.purchaseDate.getTime() <= end.getTime()) {
        total += game.price;
      }
    }
    for (const a of addOns) {
      if (!a.includeInCost) continue;
      if (a.purchaseDate && a.purchaseDate.getTime() >= from.getTime() && a.purchaseDate.getTime() <= end.getTime()) {
        total += a.amount;
      }
    }
    return total;
  };

  const metrics: MetricValue[] = [
    {
      key: "total-invested",
      label: "游戏库累计投入",
      value: round2(totalInvested),
      unit: "currency",
      basis: "cumulative",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "real-cost",
      label: "游戏真实成本",
      value: round2(totalRealCost),
      unit: "currency",
      basis: "cumulative",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "period-new-invested",
      label: "期间新增投入",
      value: round2(newInvestedIn(filters.from, to)),
      unit: "currency",
      basis: "period",
    },
    {
      key: "owned-count",
      label: "已拥有游戏数",
      value: owned.length,
      unit: "count",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "total-playtime-hours",
      label: "总游玩时长",
      value: round2(totalPlaytimeMinutes / 60),
      unit: "hours",
      basis: "cumulative",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "overall-hourly-cost",
      label: "整体每小时成本",
      value: overallHourlyCost === null ? null : round2(overallHourlyCost),
      unit: "currency-per-hour",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "completion-rate",
      label: "通关率",
      value: owned.length > 0 ? finishedCount / owned.length : null,
      unit: "percent",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
  ];

  // 趋势：新增投入（含追加内容购买日期）
  const newInvestedTrend: SeriesPoint[] = buckets.map((b) => ({
    key: b.key,
    label: b.label,
    from: b.from.toISOString(),
    to: b.to.toISOString(),
    values: { value: round2(newInvestedIn(b.from, b.to)) },
  }));

  // 分布
  const platformInvested = new Map<string, number>();
  const platformCount = new Map<string, number>();
  const statusCount = new Map<string, number>();
  const mediaCount = new Map<string, number>();
  const genreCount = new Map<string, number>();
  for (const game of owned) {
    const invested = gameTotalInvested(game, addOns);
    platformInvested.set(game.platform, (platformInvested.get(game.platform) ?? 0) + invested);
    platformCount.set(game.platform, (platformCount.get(game.platform) ?? 0) + 1);
    statusCount.set(game.status, (statusCount.get(game.status) ?? 0) + 1);
    mediaCount.set(game.mediaFormat, (mediaCount.get(game.mediaFormat) ?? 0) + 1);
    if (game.genres) {
      for (const genre of game.genres.split(/[,，]/).map((g) => g.trim()).filter(Boolean)) {
        genreCount.set(genre, (genreCount.get(genre) ?? 0) + 1);
      }
    }
  }
  const distributions = [
    ...[...platformInvested.entries()].map(([key, value]) => ({
      key: `platform-invested-${key}`,
      name: key,
      value: round2(value),
      count: platformCount.get(key),
      href: `/games?platform=${key}`,
    })),
    ...[...platformCount.entries()].map(([key, value]) => ({
      key: `platform-count-${key}`,
      name: key,
      value,
      count: value,
      href: `/games?platform=${key}`,
    })),
    ...[...statusCount.entries()].map(([key, value]) => ({
      key: `status-${key}`,
      name: key,
      value,
      count: value,
      href: `/games?status=${key}`,
    })),
    ...[...mediaCount.entries()].map(([key, value]) => ({
      key: `media-${key}`,
      name: key,
      value,
      count: value,
      href: `/games?mediaFormat=${key}`,
    })),
    ...[...genreCount.entries()].map(([key, value]) => ({
      key: `genre-${key}`,
      name: key,
      value,
      count: value,
      href: `/games?genres=${key}`,
    })),
  ];

  // 排行
  const rankings: RankingItem[] = [];

  const enriched = owned
    .map((g) => ({
      game: g,
      invested: gameTotalInvested(g, addOns),
      real: gameRealCost(g, addOns),
      playtimeHours: (g.playtimeMinutes ?? 0) / 60,
      addOnInvested: addOns.filter((a) => a.gameId === g.id && a.includeInCost).reduce((s, a) => s + a.amount, 0),
    }))
    .filter((item) => !isDeletedBy(item.game, to));

  const topInvested = [...enriched].sort((a, b) => b.invested - a.invested).slice(0, 5);
  rankings.push({ key: "top-invested", title: "总投入最高", value: 0, unit: "currency", href: "/games", subtitle: "已拥有游戏" });
  for (const item of topInvested) {
    rankings.push({
      key: `top-invested-${item.game.id}`,
      title: item.game.title,
      value: round2(item.invested),
      unit: "currency",
      subtitle: item.game.platform,
      href: `/games/${item.game.id}`,
    });
  }

  const hourlyRank = enriched.filter((item) => item.playtimeHours > 0).sort((a, b) => b.real / b.playtimeHours - a.real / a.playtimeHours).slice(0, 5);
  if (hourlyRank.length > 0) {
    rankings.push({ key: "top-hourly-cost", title: "每小时成本最高", value: 0, unit: "currency-per-hour", href: "/games", subtitle: "仅统计有游玩时长的游戏" });
    for (const item of hourlyRank) {
      rankings.push({
        key: `top-hourly-cost-${item.game.id}`,
        title: item.game.title,
        value: round2(item.real / item.playtimeHours),
        unit: "currency-per-hour",
        subtitle: `${item.playtimeHours.toFixed(1)} 小时`,
        href: `/games/${item.game.id}`,
      });
    }
  }

  const topPlaytime = [...enriched].sort((a, b) => b.playtimeHours - a.playtimeHours).slice(0, 5);
  rankings.push({ key: "top-playtime", title: "游玩时长最高", value: 0, unit: "hours", href: "/games", subtitle: "已拥有游戏" });
  for (const item of topPlaytime) {
    rankings.push({
      key: `top-playtime-${item.game.id}`,
      title: item.game.title,
      value: round2(item.playtimeHours),
      unit: "hours",
      subtitle: `投入 ¥${round2(item.invested)}`,
      href: `/games/${item.game.id}`,
    });
  }

  const topDlc = enriched.filter((item) => item.addOnInvested > 0).sort((a, b) => b.addOnInvested - a.addOnInvested).slice(0, 5);
  if (topDlc.length > 0) {
    rankings.push({ key: "top-dlc", title: "DLC/追加内容投入最高", value: 0, unit: "currency", href: "/games", subtitle: "计入成本的追加内容" });
    for (const item of topDlc) {
      rankings.push({
        key: `top-dlc-${item.game.id}`,
        title: item.game.title,
        value: round2(item.addOnInvested),
        unit: "currency",
        subtitle: `本体 ¥${round2(item.game.price)}`,
        href: `/games/${item.game.id}`,
      });
    }
  }

  const recentPurchased = enriched
    .filter((item) => item.game.purchaseDate)
    .sort((a, b) => new Date(b.game.purchaseDate!).getTime() - new Date(a.game.purchaseDate!).getTime())
    .slice(0, 5);
  if (recentPurchased.length > 0) {
    rankings.push({ key: "recent-purchased", title: "最近购买", value: 0, unit: "currency", href: "/games", subtitle: "按购买日期" });
    for (const item of recentPurchased) {
      rankings.push({
        key: `recent-purchased-${item.game.id}`,
        title: item.game.title,
        value: round2(item.invested),
        unit: "currency",
        subtitle: item.game.purchaseDate?.toISOString().slice(0, 10) ?? "",
        href: `/games/${item.game.id}`,
      });
    }
  }

  // 数据质量
  const quality = [];
  const missingPurchase = games.filter((g) => !g.purchaseDate && isOwned(g, to));
  if (missingPurchase.length > 0) {
    quality.push({
      code: "missing-purchase-date",
      domain: "games" as const,
      count: missingPurchase.length,
      message: `${missingPurchase.length} 个游戏缺少购买日期，未计入时间趋势`,
      href: "/games",
    });
  }
  const zeroPlaytime = owned.filter((g) => (g.playtimeMinutes ?? 0) <= 0);
  if (zeroPlaytime.length > 0) {
    quality.push({
      code: "zero-playtime",
      domain: "games" as const,
      count: zeroPlaytime.length,
      message: `${zeroPlaytime.length} 个已拥有游戏没有游玩时长，未计入每小时成本`,
      href: "/games",
    });
  }
  const missingAddOnDates = addOns.filter((a) => !a.purchaseDate && a.includeInCost);
  if (missingAddOnDates.length > 0) {
    quality.push({
      code: "addon-missing-purchase-date",
      domain: "games" as const,
      count: missingAddOnDates.length,
      message: `${missingAddOnDates.length} 个追加内容缺少购买日期，未计入时间趋势`,
      href: "/games",
    });
  }

  return {
    metrics,
    trends: { "new-invested": newInvestedTrend },
    distributions,
    rankings,
    quality,
  };
}

/**
 * 轻量游戏库摘要：供列表页/筛选摘要复用同一套加权口径。
 * 不依赖 filters/buckets/now，只基于当前游戏集合计算。
 * 输入使用最小字段类型，便于直接传入列表页已有的 Game 对象。
 */
type SummarizableGame = {
  id: string;
  title: string;
  platform: string;
  status: string;
  mediaFormat: string;
  price: number;
  playtimeMinutes?: number | null;
  soldPrice?: number | null;
  deletedAt?: string | Date | null;
};

export function summarizeGames(games: SummarizableGame[], addOns: Array<{ gameId: string; amount: number; includeInCost: boolean }>) {
  const owned = games.filter((g) => g.status !== "WISHLIST" && g.deletedAt === null);

  let totalInvested = 0;
  let finishedCount = 0;
  let backlogCount = 0;
  let playingCount = 0;
  let hourlyCostNumerator = 0;
  let hourlyCostDenominator = 0;

  for (const game of owned) {
    const addOnCost = addOns
      .filter((a) => a.gameId === game.id && a.includeInCost)
      .reduce((sum, a) => sum + a.amount, 0);
    const invested = game.price + addOnCost;
    const real = isPhysical(game.mediaFormat) && game.status === "SOLD" ? invested - (game.soldPrice ?? 0) : invested;
    totalInvested += invested;
    const playtimeHours = (game.playtimeMinutes ?? 0) / 60;
    if (playtimeHours > 0) {
      hourlyCostNumerator += real;
      hourlyCostDenominator += playtimeHours;
    }
    if (game.status === "FINISHED" || game.status === "COMPLETED") finishedCount++;
    if (game.status === "BACKLOG") backlogCount++;
    if (game.status === "PLAYING") playingCount++;
  }

  return {
    totalCount: owned.length,
    totalInvested: round2(totalInvested),
    finishedCount,
    backlogCount,
    playingCount,
    averageHourlyCost: hourlyCostDenominator > 0 ? round2(hourlyCostNumerator / hourlyCostDenominator) : null,
  };
}
