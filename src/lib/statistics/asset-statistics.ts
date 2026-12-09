/**
 * 实物资产统计纯计算
 *
 * 只接收普通行对象（契约类型由 test-fixtures 导出），不依赖 Prisma。
 * 所有依赖"今天"的逻辑都通过传入的 now 驱动，禁止内部 new Date()。
 *
 * 口径（与资产详情页保持一致）：
 * - 当前持有 = 截至 to 仍为 ACTIVE / RETIRED 且未软删除的实物资产；
 * - 总投入 = price + includeInCost 附加项 + includeInCost 维护费用；
 * - 日均成本 = 逐资产真实成本 ÷ inclusiveDays(购买日期, 生命周期结束日) 后求和；
 * - 回收率 = soldPrice / 总投入。
 */
import { inclusiveDays, signedDaysBetween } from "@/lib/date";
import type {
  AssetAddOnStatisticRow,
  AssetMaintenanceStatisticRow,
  AssetStatisticRow,
} from "./test-fixtures";
import type { DomainStatistics, MetricValue, RankingItem, SeriesPoint, StatisticsBucket, StatisticsFilters } from "./types";

type AssetInput = {
  trendsOnly?: boolean;
  assets: AssetStatisticRow[];
  addOns: AssetAddOnStatisticRow[];
  maintenance: AssetMaintenanceStatisticRow[];
  filters: StatisticsFilters;
  buckets: StatisticsBucket[];
  now: Date;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  x.setUTCMinutes(0, 0, 0);
  return x;
}

function endOfDay(d: Date) {
  return new Date(startOfDay(d).getTime() + 86400000 - 1);
}

function isDeletedBy(asset: AssetStatisticRow, at: Date) {
  return asset.deletedAt !== null && asset.deletedAt.getTime() <= at.getTime();
}

function isHeld(asset: AssetStatisticRow, at: Date) {
  if (asset.status !== "ACTIVE" && asset.status !== "RETIRED") return false;
  if (isDeletedBy(asset, at)) return false;
  return true;
}

type AssetCostLookup = (asset: AssetStatisticRow, at: Date) => number;

/** 按资产建立成本事件前缀和，任意时间点只需二分查找，避免趋势点反复扫描全部记录。 */
function createAssetCostLookup(addOns: AssetAddOnStatisticRow[], maintenance: AssetMaintenanceStatisticRow[]): AssetCostLookup {
  const events = new Map<string, { time: number; amount: number }[]>();
  const append = (id: string, time: number, amount: number) => {
    const list = events.get(id) ?? [];
    list.push({ time, amount });
    events.set(id, list);
  };
  for (const row of addOns) {
    if (row.includeInCost) append(row.assetId, row.purchaseDate?.getTime() ?? -Infinity, row.amount);
  }
  for (const row of maintenance) {
    if (row.includeInCost) append(row.assetId, row.date.getTime(), row.cost);
  }
  for (const list of events.values()) {
    list.sort((a, b) => a.time - b.time);
    for (let i = 1; i < list.length; i++) list[i].amount += list[i - 1].amount;
  }
  return (asset, at) => {
    const list = events.get(asset.id);
    if (!list) return asset.price;
    let low = 0;
    let high = list.length;
    const time = endOfDay(at).getTime();
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (list[mid].time <= time) low = mid + 1;
      else high = mid;
    }
    return asset.price + (low > 0 ? list[low - 1].amount : 0);
  };
}

/** 生命周期结束日：SOLD → soldDate，RETIRED → retiredDate，LOST → lostDate，否则到 at。缺失日期返回 null。 */
function lifecycleEnd(asset: AssetStatisticRow, at: Date): Date | null {
  if (asset.status === "SOLD") return asset.soldDate ?? null;
  if (asset.status === "RETIRED") return asset.retiredDate ?? null;
  if (asset.status === "LOST") return asset.lostDate ?? null;
  return at;
}

function assetRealCost(asset: AssetStatisticRow, totalInvested: number) {
  if (asset.status === "SOLD") return totalInvested - (asset.soldPrice ?? 0);
  return totalInvested;
}

function heldPurchase(at: Date, assets: AssetStatisticRow[]) {
  return assets.filter((a) => isHeld(a, at)).reduce((sum, a) => sum + a.price, 0);
}

function heldTotal(at: Date, assets: AssetStatisticRow[], costAt: AssetCostLookup) {
  return assets
    .filter((a) => isHeld(a, at))
    .reduce((sum, a) => sum + costAt(a, at), 0);
}

function activeDailyCost(at: Date, assets: AssetStatisticRow[], costAt: AssetCostLookup) {
  return assets
    .filter((a) => a.status === "ACTIVE" && !isDeletedBy(a, at))
    .reduce((sum, a) => {
      // 缺少购买日期或购买日期晚于统计时点时无法摊薄；跳过而不是按 1 天放大到汇总里。
      if (!a.purchaseDate) return sum;
      if ((signedDaysBetween(a.purchaseDate, at) ?? 0) < 0) return sum;
      const end = lifecycleEnd(a, at);
      if (!end) return sum;
      const total = costAt(a, at);
      const real = Math.max(0, assetRealCost(a, total));
      const days = inclusiveDays(a.purchaseDate, end);
      return sum + real / days;
    }, 0);
}

/** 某资产在桶末的状态；未购买或无日期返回 null */
function statusAt(asset: AssetStatisticRow, at: Date): "ACTIVE" | "RETIRED" | "SOLD" | "LOST" | null {
  if (isDeletedBy(asset, at)) return null;
  if (!asset.purchaseDate) return null;
  if (asset.purchaseDate.getTime() > at.getTime()) return null;
  if (asset.soldDate && asset.soldDate.getTime() <= at.getTime()) return "SOLD";
  if (asset.lostDate && asset.lostDate.getTime() <= at.getTime()) return "LOST";
  if (asset.retiredDate && asset.retiredDate.getTime() <= at.getTime()) return "RETIRED";
  return "ACTIVE";
}

/** 期间新增投入：购买、计入成本附加项、计入成本维护，按各自业务日期 */
function newInvestedIn(from: Date, to: Date, assets: AssetStatisticRow[], addOns: AssetAddOnStatisticRow[], maintenance: AssetMaintenanceStatisticRow[]) {
  const toEnd = endOfDay(to);
  let total = 0;
  for (const a of assets) {
    if (isDeletedBy(a, to)) continue;
    if (a.purchaseDate && a.purchaseDate.getTime() >= from.getTime() && a.purchaseDate.getTime() <= toEnd.getTime()) {
      total += a.price;
    }
  }
  for (const a of addOns) {
    if (a.includeInCost && a.purchaseDate && a.purchaseDate.getTime() >= from.getTime() && a.purchaseDate.getTime() <= toEnd.getTime()) {
      total += a.amount;
    }
  }
  for (const m of maintenance) {
    if (m.includeInCost && m.date.getTime() >= from.getTime() && m.date.getTime() <= toEnd.getTime()) {
      total += m.cost;
    }
  }
  return total;
}

/** 期间回收金额：已卖出资产的卖出金额 */
function recoveryIn(from: Date, to: Date, assets: AssetStatisticRow[]) {
  const toEnd = endOfDay(to);
  return assets
    .filter((a) => a.status === "SOLD" && a.soldDate && a.soldDate.getTime() >= from.getTime() && a.soldDate.getTime() <= toEnd.getTime())
    .reduce((sum, a) => sum + (a.soldPrice ?? 0), 0);
}

/** 期间新增投入排行（按资产归集） */
function newInvestedByAsset(from: Date, to: Date, assets: AssetStatisticRow[], addOns: AssetAddOnStatisticRow[], maintenance: AssetMaintenanceStatisticRow[]) {
  const toEnd = endOfDay(to);
  const map = new Map<string, number>();
  for (const a of assets) {
    if (isDeletedBy(a, to)) continue;
    if (a.purchaseDate && a.purchaseDate.getTime() >= from.getTime() && a.purchaseDate.getTime() <= toEnd.getTime()) {
      map.set(a.id, (map.get(a.id) ?? 0) + a.price);
    }
  }
  for (const a of addOns) {
    if (a.includeInCost && a.purchaseDate && a.purchaseDate.getTime() >= from.getTime() && a.purchaseDate.getTime() <= toEnd.getTime()) {
      map.set(a.assetId, (map.get(a.assetId) ?? 0) + a.amount);
    }
  }
  for (const m of maintenance) {
    if (m.includeInCost && m.date.getTime() >= from.getTime() && m.date.getTime() <= toEnd.getTime()) {
      map.set(m.assetId, (map.get(m.assetId) ?? 0) + m.cost);
    }
  }
  return map;
}

export function buildAssetStatistics(input: AssetInput): DomainStatistics {
  const { assets, filters, buckets, now } = input;
  const to = filters.to;
  const assetsById = new Map(assets.filter(a => !isDeletedBy(a, to)).map(a => [a.id, a]));
  // 子记录必须属于本次统计的有效资产；回收站与其他领域的成本不参与统计。
  const addOns = input.addOns.filter(row => assetsById.has(row.assetId));
  const maintenance = input.maintenance.filter(row => assetsById.has(row.assetId));
  const costAt = createAssetCostLookup(addOns, maintenance);

  const newInvestedTrend: SeriesPoint[] = buckets.map((b) => ({
    key: b.key,
    label: b.label,
    from: b.from.toISOString(),
    to: b.to.toISOString(),
    values: { value: round2(newInvestedIn(b.from, b.to, assets, addOns, maintenance)) },
  }));
  if (input.trendsOnly) return { metrics: [], distributions: [], rankings: [], quality: [], trends: { "new-invested": newInvestedTrend } };

  const metrics: MetricValue[] = [
    {
      key: "current-held-purchase",
      label: "当前持有购入金额",
      value: round2(heldPurchase(to, assets)),
      unit: "currency",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "current-held-total",
      label: "当前持有总投入",
      value: round2(heldTotal(to, assets, costAt)),
      unit: "currency",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "period-new-invested",
      label: "期间新增投入",
      value: round2(newInvestedIn(filters.from, to, assets, addOns, maintenance)),
      unit: "currency",
      basis: "period",
    },
    {
      key: "period-recovery",
      label: "期间回收金额",
      value: round2(recoveryIn(filters.from, to, assets)),
      unit: "currency",
      basis: "period",
    },
    {
      key: "active-daily-cost",
      label: "在用资产日均成本",
      value: round2(activeDailyCost(to, assets, costAt)),
      unit: "currency-per-day",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "held-count",
      label: "当前持有件数",
      value: assets.filter((a) => isHeld(a, to)).length,
      unit: "count",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
  ];

  // 趋势
  const heldTrend: SeriesPoint[] = buckets.map((b) => ({
    key: b.key,
    label: b.label,
    from: b.from.toISOString(),
    to: b.to.toISOString(),
    values: { value: round2(heldTotal(b.to, assets, costAt)) },
  }));
  const dailyCostTrend: SeriesPoint[] = buckets.map((b) => ({
    key: b.key,
    label: b.label,
    from: b.from.toISOString(),
    to: b.to.toISOString(),
    values: { value: round2(activeDailyCost(b.to, assets, costAt)) },
  }));
  const statusTrend: SeriesPoint[] = buckets.map((b) => {
    const values: Record<string, number> = { ACTIVE: 0, RETIRED: 0, SOLD: 0, LOST: 0 };
    for (const a of assets) {
      const status = statusAt(a, b.to);
      if (status) values[status] += 1;
    }
    return {
      key: b.key,
      label: b.label,
      from: b.from.toISOString(),
      to: b.to.toISOString(),
      values,
    };
  });

  // 分布：分类（当前持有总投入）、状态（全部件数）、位置（当前持有总投入）
  const heldAssets = assets.filter((a) => isHeld(a, to));
  const categoryMap = new Map<string, { name: string; value: number; count: number }>();
  const locationMap = new Map<string, { name: string; value: number; count: number }>();
  for (const a of heldAssets) {
    const total = costAt(a, to);
    if (a.categoryId) {
      const item = categoryMap.get(a.categoryId) ?? { name: a.categoryId, value: 0, count: 0 };
      item.value += total;
      item.count += 1;
      categoryMap.set(a.categoryId, item);
    }
    if (a.locationId) {
      const item = locationMap.get(a.locationId) ?? { name: a.locationId, value: 0, count: 0 };
      item.value += total;
      item.count += 1;
      locationMap.set(a.locationId, item);
    }
  }
  const statusCounts: Record<string, number> = {};
  for (const a of assets) {
    if (isDeletedBy(a, to)) continue;
    statusCounts[a.status] = (statusCounts[a.status] ?? 0) + 1;
  }

  const distributions = [
    ...[...categoryMap.entries()].map(([key, item]) => ({
      key: `category-${key}`,
      name: item.name,
      value: round2(item.value),
      count: item.count,
      href: `/assets?categoryId=${key}`,
    })),
    ...[...locationMap.entries()].map(([key, item]) => ({
      key: `location-${key}`,
      name: item.name,
      value: round2(item.value),
      count: item.count,
      href: `/assets?locationId=${key}`,
    })),
    ...Object.entries(statusCounts).map(([status, count]) => ({
      key: `status-${status}`,
      name: status,
      value: count,
      count,
      href: `/assets?status=${status}`,
    })),
  ];

  // 排行
  const rankings: RankingItem[] = [];

  const topInvested = [...heldAssets]
    .map((a) => ({ asset: a, total: costAt(a, to) }))
    .sort((x, y) => y.total - x.total)
    .slice(0, 5);
  rankings.push({
    key: "top-invested",
    title: "总投入最高",
    value: 0,
    unit: "currency",
    href: "/assets",
    subtitle: "当前持有资产",
  });
  for (const item of topInvested) {
    rankings.push({
      key: `top-invested-${item.asset.id}`,
      title: item.asset.name,
      value: round2(item.total),
      unit: "currency",
      subtitle: item.asset.status,
      href: `/assets/${item.asset.id}`,
    });
  }

  const soldAssets = assets.filter((a) => a.status === "SOLD" && !isDeletedBy(a, to));
  const recoveryRates = soldAssets
    .map((a) => {
      const total = costAt(a, a.soldDate ?? to);
      return { asset: a, total, rate: total > 0 ? (a.soldPrice ?? 0) / total : 0 };
    })
    .sort((x, y) => y.rate - x.rate);
  if (recoveryRates.length > 0) {
    rankings.push({
      key: "recovery-rate",
      title: "已卖出资产回收率",
      value: Math.round(recoveryRates[0].rate * 10000) / 10000,
      unit: "percent",
      subtitle: recoveryRates[0].asset.name,
      href: `/assets/${recoveryRates[0].asset.id}`,
    });
    for (const item of recoveryRates.slice(1)) {
      rankings.push({
        key: `recovery-rate-${item.asset.id}`,
        title: item.asset.name,
        value: Math.round(item.rate * 10000) / 10000,
        unit: "percent",
        subtitle: `卖出 ¥${item.asset.soldPrice ?? 0} / 投入 ¥${round2(item.total)}`,
        href: `/assets/${item.asset.id}`,
      });
    }
  }

  const newInvestedMap = newInvestedByAsset(filters.from, to, assets, addOns, maintenance);
  const topNew = [...newInvestedMap.entries()]
    .map(([id, value]) => ({ asset: assetsById.get(id)!, value }))
    .filter((item) => item.asset && !isDeletedBy(item.asset, to))
    .sort((x, y) => y.value - x.value)
    .slice(0, 5);
  if (topNew.length > 0) {
    rankings.push({ key: "top-new-invested", title: "期间新增投入", value: 0, unit: "currency", href: "/assets", subtitle: "区间内购买与维护" });
    for (const item of topNew) {
      rankings.push({
        key: `top-new-invested-${item.asset.id}`,
        title: item.asset.name,
        value: round2(item.value),
        unit: "currency",
        subtitle: "期间新增",
        href: `/assets/${item.asset.id}`,
      });
    }
  }

  // 数据质量
  const quality = [];
  const missingPurchase = assets.filter((a) => !a.purchaseDate && !isDeletedBy(a, to));
  if (missingPurchase.length > 0) {
    quality.push({
      code: "missing-purchase-date",
      domain: "assets" as const,
      count: missingPurchase.length,
      message: `${missingPurchase.length} 件资产缺少购买日期，未计入时间趋势`,
      href: "/assets",
    });
  }
  const invalidDates = assets.filter((a) => {
    if (isDeletedBy(a, to) || !a.purchaseDate) return false;
    const purchase = a.purchaseDate.getTime();
    if (a.retiredDate && a.retiredDate.getTime() < purchase) return true;
    if (a.soldDate && a.soldDate.getTime() < purchase) return true;
    if (a.lostDate && a.lostDate.getTime() < purchase) return true;
    return false;
  });
  if (invalidDates.length > 0) {
    quality.push({
      code: "invalid-dates",
      domain: "assets" as const,
      count: invalidDates.length,
      message: `${invalidDates.length} 件资产生命周期日期早于购买日期`,
    });
  }
  const futurePurchase = assets.filter((a) => a.purchaseDate && a.purchaseDate.getTime() > now.getTime());
  if (futurePurchase.length > 0) {
    quality.push({
      code: "future-purchase-date",
      domain: "assets" as const,
      count: futurePurchase.length,
      message: `${futurePurchase.length} 件资产购买日期晚于今天，未计入时间趋势`,
    });
  }

  return {
    metrics,
    trends: {
      "held-total": heldTrend,
      "new-invested": newInvestedTrend,
      "active-daily-cost": dailyCostTrend,
      "status-count": statusTrend,
    },
    distributions,
    rankings,
    quality,
  };
}
