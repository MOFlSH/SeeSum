/**
 * 游戏库统计纯计算（档案 + 多持有版本模型）
 *
 * 口径（PRD 第 8 节，与 src/lib/games/cost.ts 共用同一套版本投入公式）：
 * - 版本投入 = paidAmountCny + Σ(includeInCost=true 且未删除的追加消费 paidAmountCny)；
 * - 累计投入包含后来卖出的版本；当前持有投入只含 ACTIVE 版本；
 * - 回收包含 SOLD 版本卖出款与已计入成本的追加内容退款；历史真实成本允许为负数；
 * - 期间净支出按购买、追加、卖出事件日期归桶，仅包含有日期的行；
 * - 快照指标使用当前持有状态，asOf = 报告生成日期，不重构历史持有状态；
 * - 愿望单指标独立于资产统计。
 */
import type {
  GameAddOnStatisticRow,
  GameOwnershipStatisticRow,
  GameStatisticRow,
  GameWishStatisticRow,
} from "./test-fixtures";
import { duplicatePurchaseCost, median, ownershipCost, type OwnershipCostInput } from "@/lib/games/cost";
import {
  gameAcquisitionTypeLabel,
  gameMediaFormatV2Label,
  gamePlayStatusLabel,
  gameWishPriorityLabel,
} from "@/lib/format";
import type { DataQualityIssue, DistributionItem, DomainStatistics, MetricValue, RankingItem, SeriesPoint, StatisticsBucket, StatisticsFilters } from "./types";

type GameInput = {
  trendsOnly?: boolean;
  games: GameStatisticRow[];
  ownerships: GameOwnershipStatisticRow[];
  addOns: GameAddOnStatisticRow[];
  wishes: GameWishStatisticRow[];
  filters: StatisticsFilters;
  buckets: StatisticsBucket[];
  now: Date;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const PHYSICAL = new Set(["CARTRIDGE", "DISC"]);

function ownershipCostInput(
  ownership: GameOwnershipStatisticRow,
  addOns: GameAddOnStatisticRow[]
): OwnershipCostInput {
  return {
    acquisitionType: ownership.acquisitionType as OwnershipCostInput["acquisitionType"],
    ownershipStatus: ownership.ownershipStatus as OwnershipCostInput["ownershipStatus"],
    paidAmountCny: ownership.paidAmountCny,
    soldAmountCny: ownership.soldAmountCny,
    purchaseDate: ownership.purchaseDate,
    createdAt: ownership.createdAt.toISOString(),
    deletedAt: ownership.deletedAt,
    addOns: addOns
      .filter((a) => a.ownershipId === ownership.id)
      .map((a) => ({ paidAmountCny: a.paidAmountCny, includeInCost: a.includeInCost, deletedAt: a.deletedAt, refunds: a.refunds })),
  };
}

function inPeriod(date: Date | null, from: Date, to: Date) {
  if (!date) return false;
  const end = new Date(to.getTime() + 86400000 - 1);
  return date.getTime() >= from.getTime() && date.getTime() <= end.getTime();
}

/** 桶边界：buildBuckets 的 to 已是当日 23:59:59.999，直接比较不重复加一天。 */
function inBucket(date: Date | null, bucket: StatisticsBucket) {
  if (!date) return false;
  return date.getTime() >= bucket.from.getTime() && date.getTime() <= bucket.to.getTime();
}

function ratingBand(rating: number): string {
  if (rating >= 9) return "9.0-10.0";
  if (rating >= 8) return "8.0-8.5";
  if (rating >= 7) return "7.0-7.5";
  if (rating >= 6) return "6.0-6.5";
  return "1.0-5.5";
}

export function buildGameStatistics(input: GameInput): DomainStatistics {
  const { games, ownerships, addOns, wishes, filters, buckets, now } = input;
  const from = filters.from;
  const to = filters.to;

  const liveGames = games.filter((g) => !g.deletedAt || g.deletedAt.getTime() > to.getTime());
  const liveOwnerships = ownerships.filter((o) => !o.deletedAt);
  const liveAddOns = addOns.filter((a) => !a.deletedAt);

  const ownershipsByGame = new Map<string, GameOwnershipStatisticRow[]>();
  for (const ownership of liveOwnerships) {
    const list = ownershipsByGame.get(ownership.gameId) ?? [];
    list.push(ownership);
    ownershipsByGame.set(ownership.gameId, list);
  }

  const gameIdsWithHistory = new Set(liveOwnerships.map((o) => o.gameId));
  const collectionGames = liveGames.filter((g) => gameIdsWithHistory.has(g.id));

  const cashFlow: SeriesPoint[] = buckets.map((bucket) => {
    let purchase = 0;
    let addon = 0;
    let recovery = 0;
    for (const ownership of liveOwnerships) {
      if (inBucket(ownership.purchaseDate, bucket)) {
        purchase += ownership.paidAmountCny ?? 0;
      }
      if (ownership.ownershipStatus === "SOLD" && inBucket(ownership.soldDate, bucket)) {
        recovery += ownership.soldAmountCny ?? 0;
      }
    }
    for (const addOn of liveAddOns) {
      if (addOn.includeInCost && inBucket(addOn.purchaseDate, bucket)) {
        addon += addOn.paidAmountCny;
      }
      if (addOn.includeInCost) for (const refund of addOn.refunds ?? []) {
        if (!refund.deletedAt && inBucket(refund.refundedAt, bucket)) recovery += refund.amountCny;
      }
    }
    const net = purchase + addon - recovery;
    return {
      key: bucket.key,
      label: bucket.label,
      from: bucket.from.toISOString(),
      to: bucket.to.toISOString(),
      values: { purchase: round2(purchase), addon: round2(addon), recovery: round2(recovery), net: round2(net) },
    };
  });

  if (input.trendsOnly) return { metrics: [], distributions: [], rankings: [], quality: [], trends: { "cash-flow": cashFlow } };

  const addOnsByOwnership = new Map<string, GameAddOnStatisticRow[]>();
  for (const addOn of liveAddOns) {
    const list = addOnsByOwnership.get(addOn.ownershipId) ?? [];
    list.push(addOn);
    addOnsByOwnership.set(addOn.ownershipId, list);
  }

  // ===== 金额 =====
  const investedByOwnership = new Map<string, number>();
  const recoveredByOwnership = new Map<string, number>();
  for (const ownership of liveOwnerships) {
    const cost = ownershipCost(ownershipCostInput(ownership, addOnsByOwnership.get(ownership.id) ?? []));
    investedByOwnership.set(ownership.id, cost.invested);
    recoveredByOwnership.set(ownership.id, cost.recovered);
  }

  const totalInvested = round2(liveOwnerships.reduce((sum, o) => sum + (investedByOwnership.get(o.id) ?? 0), 0));
  const currentInvested = round2(
    liveOwnerships
      .filter((o) => o.ownershipStatus === "ACTIVE")
      .reduce((sum, o) => sum + (investedByOwnership.get(o.id) ?? 0), 0)
  );
  const recovered = round2(liveOwnerships.reduce((sum, o) => sum + (recoveredByOwnership.get(o.id) ?? 0), 0));
  const realCost = round2(totalInvested - recovered);

  // 期间净支出：购入 + 追加 - 回收（仅日期在区间内的行）
  let periodPurchase = 0;
  let periodAddOn = 0;
  let periodRecovery = 0;
  for (const ownership of liveOwnerships) {
    if (inPeriod(ownership.purchaseDate, from, to)) {
      periodPurchase += ownership.paidAmountCny ?? 0;
    }
    if (ownership.ownershipStatus === "SOLD" && inPeriod(ownership.soldDate, from, to)) {
      periodRecovery += ownership.soldAmountCny ?? 0;
    }
  }
  for (const addOn of liveAddOns) {
    if (addOn.includeInCost && inPeriod(addOn.purchaseDate, from, to)) {
      periodAddOn += addOn.paidAmountCny;
    }
    if (addOn.includeInCost) for (const refund of addOn.refunds ?? []) {
      if (!refund.deletedAt && inPeriod(refund.refundedAt, from, to)) periodRecovery += refund.amountCny;
    }
  }
  const periodNetSpend = round2(periodPurchase + periodAddOn - periodRecovery);

  // ===== 效率 =====
  const addOnInvested = round2(
    liveAddOns.filter((a) => a.includeInCost).reduce((sum, a) => sum + a.paidAmountCny, 0)
  );
  const addOnShare = totalInvested > 0 ? round2(addOnInvested / totalInvested) : null;

  const paidPrices = liveOwnerships
    .filter((o) => o.acquisitionType === "PURCHASED" && o.paidAmountCny != null)
    .map((o) => o.paidAmountCny as number);
  const paidAverage = paidPrices.length > 0 ? round2(paidPrices.reduce((s, p) => s + p, 0) / paidPrices.length) : null;
  const paidMedian = median(paidPrices);

  let duplicatePurchaseCount = 0;
  let duplicatePurchaseInvested = 0;
  for (const [gameId, list] of ownershipsByGame) {
    if (list.filter((o) => o.acquisitionType === "PURCHASED").length >= 2) {
      duplicatePurchaseCount += 1;
    }
    duplicatePurchaseInvested += duplicatePurchaseCost(
      list.map((o) => ownershipCostInput(o, addOnsByOwnership.get(o.id) ?? []))
    );
  }
  duplicatePurchaseInvested = round2(duplicatePurchaseInvested);

  const soldPhysical = liveOwnerships.filter(
    (o) => o.ownershipStatus === "SOLD" && PHYSICAL.has(o.mediaFormat)
  );
  const soldPhysicalRecovered = soldPhysical.reduce((s, o) => s + (o.soldAmountCny ?? 0), 0);
  const soldPhysicalInvested = soldPhysical.reduce((s, o) => s + (investedByOwnership.get(o.id) ?? 0), 0);
  const recoveryRate = soldPhysicalInvested > 0 ? round2(soldPhysicalRecovered / soldPhysicalInvested) : null;

  const finishedCount = collectionGames.filter(
    (g) => g.playStatus === "FINISHED" || g.playStatus === "COMPLETED"
  ).length;
  const completionRate = collectionGames.length > 0 ? round2(finishedCount / collectionGames.length) : null;

  const ratedGames = collectionGames.filter((g) => g.rating != null);
  const ratedAverage =
    ratedGames.length > 0
      ? round2(ratedGames.reduce((s, g) => s + (g.rating as number), 0) / ratedGames.length)
      : null;

  const activeOwnershipCount = liveOwnerships.filter((o) => o.ownershipStatus === "ACTIVE").length;
  const activeGameIds = new Set(
    liveOwnerships
      .filter((ownership) => ownership.ownershipStatus === "ACTIVE")
      .map((ownership) => ownership.gameId)
  );
  const currentCollectionCount = collectionGames.filter((game) => activeGameIds.has(game.id)).length;

  // ===== 指标 =====
  const metrics: MetricValue[] = [
    { key: "total-invested", label: "游戏库累计投入", value: totalInvested, unit: "currency", basis: "cumulative", asOf: to.toISOString().slice(0, 10) },
    { key: "current-invested", label: "当前持有投入", value: currentInvested, unit: "currency", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "recovered", label: "累计回收", value: recovered, unit: "currency", basis: "cumulative", asOf: to.toISOString().slice(0, 10) },
    { key: "real-cost", label: "历史真实成本", value: realCost, unit: "currency", basis: "cumulative", asOf: to.toISOString().slice(0, 10) },
    { key: "period-net-spend", label: "期间净支出", value: periodNetSpend, unit: "currency", basis: "period" },
    { key: "current-collection-count", label: "当前收藏数", value: currentCollectionCount, unit: "count", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "active-ownership-count", label: "当前持有版本数", value: activeOwnershipCount, unit: "count", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "completion-rate", label: "通关率", value: completionRate, unit: "percent", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "add-on-invested", label: "追加消费投入", value: addOnInvested, unit: "currency", basis: "cumulative", asOf: to.toISOString().slice(0, 10) },
    { key: "add-on-share", label: "追加消费占比", value: addOnShare, unit: "percent", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "paid-average-price", label: "付费版本平均购入价", value: paidAverage, unit: "currency", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "paid-median-price", label: "付费版本中位购入价", value: paidMedian, unit: "currency", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "duplicate-purchase-count", label: "重复购买游戏数", value: duplicatePurchaseCount, unit: "count", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "duplicate-purchase-invested", label: "重复购买投入", value: duplicatePurchaseInvested, unit: "currency", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "recovery-rate", label: "实体回收率", value: recoveryRate, unit: "percent", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "rated-average", label: "平均评分", value: ratedAverage, unit: "count", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
    { key: "wishlist-count", label: "愿望游戏数", value: wishes.length, unit: "count", basis: "snapshot", asOf: to.toISOString().slice(0, 10) },
  ];

  // ===== 趋势 =====
  const newPaidOwnerships: SeriesPoint[] = buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    from: bucket.from.toISOString(),
    to: bucket.to.toISOString(),
    values: {
      value: liveOwnerships.filter(
        (o) => o.acquisitionType === "PURCHASED" && inBucket(o.purchaseDate, bucket)
      ).length,
    },
  }));

  // ===== 构成 =====
  const distributions: DistributionItem[] = [];
  const platformCount = new Map<string, number>();
  const platformInvested = new Map<string, number>();
  const storeInvested = new Map<string, number>();
  const channelInvested = new Map<string, number>();
  const mediaCount = new Map<string, number>();
  const mediaInvested = new Map<string, number>();
  const acquisitionCount = new Map<string, number>();
  const playStatusCount = new Map<string, number>();
  const ratingCount = new Map<string, number>();
  const ratingInvested = new Map<string, number>();
  const genreCount = new Map<string, number>();

  for (const game of collectionGames) {
    playStatusCount.set(game.playStatus, (playStatusCount.get(game.playStatus) ?? 0) + 1);
    if (game.genres) {
      for (const genre of game.genres.split(/[,，]/).map((g) => g.trim()).filter(Boolean)) {
        genreCount.set(genre, (genreCount.get(genre) ?? 0) + 1);
      }
    }
  }
  for (const ownership of liveOwnerships) {
    const invested = investedByOwnership.get(ownership.id) ?? 0;
    if (ownership.ownershipStatus === "ACTIVE") {
      platformCount.set(ownership.platform, (platformCount.get(ownership.platform) ?? 0) + 1);
      mediaCount.set(ownership.mediaFormat, (mediaCount.get(ownership.mediaFormat) ?? 0) + 1);
    }
    platformInvested.set(ownership.platform, (platformInvested.get(ownership.platform) ?? 0) + invested);
    mediaInvested.set(ownership.mediaFormat, (mediaInvested.get(ownership.mediaFormat) ?? 0) + invested);
    acquisitionCount.set(ownership.acquisitionType, (acquisitionCount.get(ownership.acquisitionType) ?? 0) + 1);
    if (ownership.store) {
      storeInvested.set(ownership.store, (storeInvested.get(ownership.store) ?? 0) + invested);
    }
    if (ownership.purchaseChannel) {
      channelInvested.set(ownership.purchaseChannel, (channelInvested.get(ownership.purchaseChannel) ?? 0) + invested);
    }
  }
  for (const game of ratedGames) {
    const band = ratingBand(game.rating as number);
    ratingCount.set(band, (ratingCount.get(band) ?? 0) + 1);
    const invested = (ownershipsByGame.get(game.id) ?? []).reduce(
      (s, o) => s + (investedByOwnership.get(o.id) ?? 0),
      0
    );
    ratingInvested.set(band, (ratingInvested.get(band) ?? 0) + invested);
  }

  for (const [name, value] of platformCount) distributions.push({ key: `platform-count-${name}`, name, value, count: value, href: `/games?platform=${name}` });
  for (const [name, value] of platformInvested) distributions.push({ key: `platform-invested-${name}`, name, value: round2(value), count: platformCount.get(name), href: `/games?platform=${name}` });
  for (const [name, value] of storeInvested) distributions.push({ key: `store-invested-${name}`, name, value: round2(value), count: undefined, href: `/games?store=${name}` });
  for (const [name, value] of channelInvested) distributions.push({ key: `purchase-channel-invested-${name}`, name, value: round2(value), count: undefined, href: "/games" });
  for (const [name, value] of mediaCount) distributions.push({ key: `media-count-${name}`, name, label: gameMediaFormatV2Label[name] ?? name, value, count: value, href: `/games?mediaFormat=${name}` });
  for (const [name, value] of mediaInvested) distributions.push({ key: `media-invested-${name}`, name, label: gameMediaFormatV2Label[name] ?? name, value: round2(value), count: mediaCount.get(name), href: `/games?mediaFormat=${name}` });
  for (const [name, value] of acquisitionCount) distributions.push({ key: `acquisition-count-${name}`, name, label: gameAcquisitionTypeLabel[name] ?? name, value, count: value, href: `/games?acquisitionType=${name}` });
  for (const [name, value] of playStatusCount) distributions.push({ key: `play-status-${name}`, name, label: gamePlayStatusLabel[name] ?? name, value, count: value, href: `/games?playStatus=${name}` });
  for (const [name, value] of ratingCount) distributions.push({ key: `rating-band-count-${name}`, name, value, count: value, href: "/games" });
  for (const [name, value] of ratingInvested) distributions.push({ key: `rating-band-invested-${name}`, name, value: round2(value), count: ratingCount.get(name), href: "/games" });
  for (const [name, value] of genreCount) distributions.push({ key: `genre-count-${name}`, name, value, count: value, href: `/games?genre=${name}` });

  const wishPriorityCount = new Map<string, number>();
  const wishPlatformCount = new Map<string, number>();
  for (const wish of wishes) {
    wishPriorityCount.set(wish.priority, (wishPriorityCount.get(wish.priority) ?? 0) + 1);
    if (wish.desiredPlatform) {
      wishPlatformCount.set(wish.desiredPlatform, (wishPlatformCount.get(wish.desiredPlatform) ?? 0) + 1);
    }
  }
  for (const [name, value] of wishPriorityCount) distributions.push({ key: `wishlist-priority-${name}`, name, label: gameWishPriorityLabel[name] ?? name, value, count: value, href: "/games?view=wishlist" });
  for (const [name, value] of wishPlatformCount) distributions.push({ key: `wishlist-platform-${name}`, name, value, count: value, href: "/games?view=wishlist" });

  // ===== 排行 =====
  const rankings: RankingItem[] = [];
  const gameInvested = new Map<string, number>();
  for (const [gameId, list] of ownershipsByGame) {
    gameInvested.set(gameId, round2(list.reduce((s, o) => s + (investedByOwnership.get(o.id) ?? 0), 0)));
  }
  const titleOf = (gameId: string) => liveGames.find((g) => g.id === gameId)?.title ?? gameId;
  const topInvested = [...gameInvested.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (topInvested.length > 0) {
    rankings.push({ key: "top-invested", title: "累计投入最高", value: 0, unit: "currency", href: "/games" });
    for (const [gameId, value] of topInvested) {
      rankings.push({ key: `top-invested-${gameId}`, title: titleOf(gameId), value, unit: "currency", href: `/games/${gameId}` });
    }
  }
  const addOnByGame = new Map<string, number>();
  for (const addOn of liveAddOns) {
    if (!addOn.includeInCost) continue;
    const ownership = liveOwnerships.find((o) => o.id === addOn.ownershipId);
    if (!ownership) continue;
    addOnByGame.set(ownership.gameId, (addOnByGame.get(ownership.gameId) ?? 0) + addOn.paidAmountCny);
  }
  const topAddOn = [...addOnByGame.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (topAddOn.length > 0) {
    rankings.push({ key: "top-addon", title: "追加消费最高", value: 0, unit: "currency", href: "/games" });
    for (const [gameId, value] of topAddOn) {
      rankings.push({ key: `top-addon-${gameId}`, title: titleOf(gameId), value: round2(value), unit: "currency", href: `/games/${gameId}` });
    }
  }
  const dupByGame = [...ownershipsByGame.entries()]
    .map(([gameId, list]) => [gameId, duplicatePurchaseCost(list.map((o) => ownershipCostInput(o, addOnsByOwnership.get(o.id) ?? [])))] as const)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  if (dupByGame.length > 0) {
    rankings.push({ key: "top-duplicate", title: "重复购买投入最高", value: 0, unit: "currency", href: "/games" });
    for (const [gameId, value] of dupByGame) {
      rankings.push({ key: `top-duplicate-${gameId}`, title: titleOf(gameId), value: round2(value), unit: "currency", href: `/games/${gameId}` });
    }
  }
  const recentPurchases = liveOwnerships
    .filter((o) => o.purchaseDate)
    .sort((a, b) => (b.purchaseDate as Date).getTime() - (a.purchaseDate as Date).getTime())
    .slice(0, 5);
  if (recentPurchases.length > 0) {
    rankings.push({ key: "recent-purchased", title: "最近购入", value: 0, unit: "currency", href: "/games" });
    for (const ownership of recentPurchases) {
      rankings.push({
        key: `recent-purchased-${ownership.id}`,
        title: titleOf(ownership.gameId),
        value: investedByOwnership.get(ownership.id) ?? 0,
        unit: "currency",
        subtitle: ownership.purchaseDate?.toISOString().slice(0, 10) ?? "",
        href: `/games/${ownership.gameId}`,
      });
    }
  }
  const soldByGame = new Map<string, number>();
  for (const ownership of liveOwnerships) {
    if (ownership.ownershipStatus !== "SOLD") continue;
    soldByGame.set(ownership.gameId, (soldByGame.get(ownership.gameId) ?? 0) + (ownership.soldAmountCny ?? 0));
  }
  const topRecovery = [...soldByGame.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (topRecovery.length > 0) {
    rankings.push({ key: "top-recovery", title: "实体回收金额最高", value: 0, unit: "currency", href: "/games" });
    for (const [gameId, value] of topRecovery) {
      rankings.push({ key: `top-recovery-${gameId}`, title: titleOf(gameId), value: round2(value), unit: "currency", href: `/games/${gameId}` });
    }
  }

  // ===== 数据质量 =====
  const quality: DataQualityIssue[] = [];
  const missingPaidCny = liveOwnerships.filter(
    (o) => o.acquisitionType === "PURCHASED" && o.paidAmountCny == null
  );
  if (missingPaidCny.length > 0) {
    quality.push({
      code: "missing-paid-cny",
      domain: "games",
      count: missingPaidCny.length,
      message: `${missingPaidCny.length} 个付费版本缺少人民币实际支付金额，未计入投入统计`,
      href: "/games",
    });
  }
  const missingPurchaseDate = liveOwnerships.filter((o) => !o.purchaseDate);
  if (missingPurchaseDate.length > 0) {
    quality.push({
      code: "missing-purchase-date",
      domain: "games",
      count: missingPurchaseDate.length,
      message: `${missingPurchaseDate.length} 个持有版本缺少购买日期，未计入期间趋势`,
      href: "/games",
    });
  }
  const missingPlatform = liveOwnerships.filter((o) => !o.platform);
  if (missingPlatform.length > 0) {
    quality.push({
      code: "missing-platform",
      domain: "games",
      count: missingPlatform.length,
      message: `${missingPlatform.length} 个持有版本缺少平台，未计入平台构成`,
      href: "/games",
    });
  }
  const incompleteSale = liveOwnerships.filter(
    (o) => o.ownershipStatus === "SOLD" && (!o.soldDate || o.soldAmountCny == null)
  );
  if (incompleteSale.length > 0) {
    quality.push({
      code: "incomplete-sale",
      domain: "games",
      count: incompleteSale.length,
      message: `${incompleteSale.length} 个已卖出版本缺少卖出日期或回收金额`,
      href: "/games",
    });
  }

  return {
    metrics,
    trends: { "cash-flow": cashFlow, "new-paid-ownerships": newPaidOwnerships },
    distributions,
    rankings,
    quality,
  };
}
