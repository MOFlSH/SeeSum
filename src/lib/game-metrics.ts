import { prisma } from "@/lib/prisma";
import { calculateGameMetrics } from "@/lib/game-cost";
import type { Game } from "@/lib/types";

const DAY = 86400000;

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function dateKey(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isSameYearMonth(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/**
 * 游戏库顶部统计摘要
 */
export type GameLibrarySummary = {
  totalCount: number;
  totalInvested: number;
  finishedCount: number;
  backlogCount: number;
  playingCount: number;
  averageHourlyCost: number | null;
  totalPlaytimeHours: number;
  thisMonthAdded: number;
  thisMonthInvested: number;
  platformDistribution: { platform: string; count: number; invested: number }[];
  statusDistribution: { status: string; count: number }[];
};

async function loadGamesForMetrics() {
  return prisma.game.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      title: true,
      platform: true,
      store: true,
      mediaFormat: true,
      status: true,
      price: true,
      currency: true,
      coverImage: true,
      purchaseDate: true,
      soldDate: true,
      soldPrice: true,
      soldChannel: true,
      developer: true,
      publisher: true,
      releaseDate: true,
      genres: true,
      playtimeMinutes: true,
      lastPlayedAt: true,
      rating: true,
      worthKeeping: true,
      createdAt: true,
      updatedAt: true,
      addOns: {
        select: { id: true, amount: true, includeInCost: true },
        orderBy: { createdAt: "desc" }
      }
    }
  });
}

export async function getGameLibrarySummary(): Promise<GameLibrarySummary> {
  const games = await loadGamesForMetrics();
  const today = startOfToday();

  let totalInvested = 0;
  let totalPlaytimeMinutes = 0;
  let finishedCount = 0;
  let backlogCount = 0;
  let playingCount = 0;
  let thisMonthAdded = 0;
  let thisMonthInvested = 0;
  let hourlyCostNumerator = 0; // Σ 有游玩时长游戏的真实成本
  let hourlyCostDenominator = 0; // Σ 对应游玩小时（加权口径）

  const platformMap = new Map<string, { count: number; invested: number }>();
  const statusMap = new Map<string, number>();

  for (const game of games) {
    const gameDTO = {
      ...game,
      addOns: game.addOns
    } as unknown as Game;
    const metrics = calculateGameMetrics(gameDTO);
    totalInvested += metrics.totalInvested;
    totalPlaytimeMinutes += game.playtimeMinutes ?? 0;

    if (metrics.playtimeHours > 0) {
      hourlyCostNumerator += metrics.realCost;
      hourlyCostDenominator += metrics.playtimeHours;
    }

    if (game.status === "FINISHED" || game.status === "COMPLETED") finishedCount++;
    if (game.status === "BACKLOG") backlogCount++;
    if (game.status === "PLAYING") playingCount++;

    // 本月新增（按购买日期）
    if (game.purchaseDate && isSameYearMonth(new Date(game.purchaseDate), today)) {
      thisMonthAdded++;
      thisMonthInvested += metrics.totalInvested;
    }

    // 平台分布
    const platformEntry = platformMap.get(game.platform) ?? { count: 0, invested: 0 };
    platformEntry.count++;
    platformEntry.invested += metrics.totalInvested;
    platformMap.set(game.platform, platformEntry);

    // 状态分布
    statusMap.set(game.status, (statusMap.get(game.status) ?? 0) + 1);
  }

  const totalPlaytimeHours = totalPlaytimeMinutes / 60;
  const averageHourlyCost = hourlyCostDenominator > 0 ? hourlyCostNumerator / hourlyCostDenominator : null;

  return {
    totalCount: games.length,
    totalInvested,
    finishedCount,
    backlogCount,
    playingCount,
    averageHourlyCost,
    totalPlaytimeHours,
    thisMonthAdded,
    thisMonthInvested,
    platformDistribution: Array.from(platformMap.entries())
      .map(([platform, value]) => ({ platform, ...value }))
      .sort((a, b) => b.invested - a.invested),
    statusDistribution: Array.from(statusMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count)
  };
}

/**
 * 趋势分析：按月累计投入
 */
export type GameTrendPoint = { name: string; value: number; cumulative: number };

export async function getGameInvestmentTrend(): Promise<{
  thisYearTrend: GameTrendPoint[];
  allTrend: GameTrendPoint[];
}> {
  const games = await prisma.game.findMany({
    where: { deletedAt: null, purchaseDate: { not: null } },
    select: { price: true, purchaseDate: true, addOns: { select: { amount: true, includeInCost: true, purchaseDate: true } } }
  });

  type Point = { date: Date; amount: number };
  const points: Point[] = [];
  for (const game of games) {
    if (!game.purchaseDate) continue;
    const gameAmount = game.price;
    points.push({ date: new Date(game.purchaseDate), amount: gameAmount });
    for (const addOn of game.addOns) {
      if (!addOn.includeInCost || !addOn.purchaseDate) continue;
      points.push({ date: new Date(addOn.purchaseDate), amount: addOn.amount });
    }
  }
  points.sort((a, b) => a.date.getTime() - b.date.getTime());

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();

  // 本年按月新增
  const thisYearTrend: GameTrendPoint[] = [];
  for (let month = 0; month <= currentMonth; month++) {
    const monthEnd = new Date(currentYear, month + 1, 0);
    const monthStart = new Date(currentYear, month, 1);
    const sum = points
      .filter((p) => p.date >= monthStart && p.date <= monthEnd)
      .reduce((s, p) => s + p.amount, 0);
    thisYearTrend.push({ name: `${month + 1}月`, value: Math.round(sum * 100) / 100, cumulative: 0 });
  }
  // 累计
  let running = 0;
  for (const point of thisYearTrend) {
    running += point.value;
    point.cumulative = Math.round(running * 100) / 100;
  }

  // 全部按月累计（步长根据范围调整）
  const minDate = points.length > 0 ? points[0].date : new Date(today.getFullYear(), today.getMonth() - 11, 1);
  const totalMonths = (today.getFullYear() - minDate.getFullYear()) * 12 + (today.getMonth() - minDate.getMonth());
  let step = 1;
  if (totalMonths > 60) step = 6;
  else if (totalMonths > 36) step = 3;
  else if (totalMonths > 18) step = 2;

  const allTrend: GameTrendPoint[] = [];
  const temp = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
  let cumulative = 0;
  while (temp <= today) {
    const monthStart = new Date(temp.getFullYear(), temp.getMonth(), 1);
    const monthEnd = new Date(temp.getFullYear(), temp.getMonth() + 1, 0);
    const sum = points
      .filter((p) => p.date >= monthStart && p.date <= monthEnd)
      .reduce((s, p) => s + p.amount, 0);
    cumulative += sum;
    allTrend.push({
      name: `${String(temp.getFullYear()).slice(-2)}年${temp.getMonth() + 1}月`,
      value: Math.round(sum * 100) / 100,
      cumulative: Math.round(cumulative * 100) / 100
    });
    temp.setMonth(temp.getMonth() + step);
  }

  return { thisYearTrend, allTrend };
}

/**
 * 排行：投入最高、每小时成本最高、游玩时长最高、DLC 投入最高、最近购买
 */
export type GameRankItem = {
  id: string;
  title: string;
  platform: string;
  coverImage?: string | null;
  value: number;
  sub?: string;
};

export async function getGameRankings() {
  const games = await loadGamesForMetrics();
  const enriched = games.map((game) => {
    const gameDTO = { ...game, addOns: game.addOns } as unknown as Game;
    const metrics = calculateGameMetrics(gameDTO);
    const addOnInvested = game.addOns.filter((a) => a.includeInCost).reduce((s, a) => s + a.amount, 0);
    return { game, metrics, addOnInvested };
  });

  const topInvested: GameRankItem[] = enriched
    .sort((a, b) => b.metrics.totalInvested - a.metrics.totalInvested)
    .slice(0, 5)
    .map((item) => ({
      id: item.game.id,
      title: item.game.title,
      platform: item.game.platform,
      coverImage: item.game.coverImage,
      value: Math.round(item.metrics.totalInvested * 100) / 100,
      sub: `本体 ${item.game.price} + DLC ${item.addOnInvested}`
    }));

  const topHourlyCost: GameRankItem[] = enriched
    .filter((item) => item.metrics.hourlyCost !== null)
    .sort((a, b) => (b.metrics.hourlyCost ?? 0) - (a.metrics.hourlyCost ?? 0))
    .slice(0, 5)
    .map((item) => ({
      id: item.game.id,
      title: item.game.title,
      platform: item.game.platform,
      coverImage: item.game.coverImage,
      value: Math.round((item.metrics.hourlyCost ?? 0) * 100) / 100,
      sub: `${item.metrics.playtimeHours.toFixed(1)} 小时`
    }));

  const topPlaytime: GameRankItem[] = enriched
    .sort((a, b) => (b.game.playtimeMinutes ?? 0) - (a.game.playtimeMinutes ?? 0))
    .slice(0, 5)
    .map((item) => ({
      id: item.game.id,
      title: item.game.title,
      platform: item.game.platform,
      coverImage: item.game.coverImage,
      value: Math.round((item.game.playtimeMinutes ?? 0) / 60 * 10) / 10,
      sub: `${item.metrics.totalInvested} 元`
    }));

  const topDlcInvested: GameRankItem[] = enriched
    .filter((item) => item.addOnInvested > 0)
    .sort((a, b) => b.addOnInvested - a.addOnInvested)
    .slice(0, 5)
    .map((item) => ({
      id: item.game.id,
      title: item.game.title,
      platform: item.game.platform,
      coverImage: item.game.coverImage,
      value: Math.round(item.addOnInvested * 100) / 100,
      sub: `本体 ${item.game.price}`
    }));

  const recentPurchased: GameRankItem[] = enriched
    .filter((item) => item.game.purchaseDate)
    .sort((a, b) => new Date(b.game.purchaseDate!).getTime() - new Date(a.game.purchaseDate!).getTime())
    .slice(0, 5)
    .map((item) => ({
      id: item.game.id,
      title: item.game.title,
      platform: item.game.platform,
      coverImage: item.game.coverImage,
      value: Math.round(item.metrics.totalInvested * 100) / 100,
      sub: dateKey(new Date(item.game.purchaseDate!))
    }));

  return {
    topInvested,
    topHourlyCost,
    topPlaytime,
    topDlcInvested,
    recentPurchased
  };
}

/**
 * 类型分布
 */
export async function getGameGenreDistribution() {
  const games = await prisma.game.findMany({
    where: { deletedAt: null, genres: { not: null } },
    select: { genres: true, price: true }
  });

  const genreMap = new Map<string, { count: number; invested: number }>();
  for (const game of games) {
    if (!game.genres) continue;
    const genres = game.genres.split(/[,，]/).map((g) => g.trim()).filter(Boolean);
    for (const genre of genres) {
      const entry = genreMap.get(genre) ?? { count: 0, invested: 0 };
      entry.count++;
      entry.invested += game.price;
      genreMap.set(genre, entry);
    }
  }

  return Array.from(genreMap.entries())
    .map(([name, value]) => ({ name, ...value }))
    .sort((a, b) => b.count - a.count);
}
