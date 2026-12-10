/**
 * 订阅服务统计纯计算
 *
 * 口径：
 * - 实际支付仅来自 billDate 在范围内且 status === "paid" 的账单；
 * - 已软删除的订阅（deletedAt 非空）仍计入期间/本年/累计付款、趋势与排行，
 *   删除服务不等于退款；当前服务数量、周期折算和未来付款预算则按 deletedAt 排除；
 * - 周期估算复用 estimateSubscriptionCosts（最近完整 paid 周期优先）；
 * - ONE_TIME / lifetime / cancelled / expired 不进入周期估算；
 * - 30 天内待续费仅统计未来 30 天内到期的有效周期订阅。
 */
import { isRecurringSubscriptionActive, subscriptionPaymentForecast } from "@/lib/subscription-state";
import { estimateSubscriptionCosts } from "@/lib/subscription-cost";
import { billingCycleLabel, subscriptionSourceLabel } from "@/lib/format";
import type { SubscriptionBillStatisticRow, SubscriptionStatisticRow } from "./test-fixtures";
import type { DomainStatistics, MetricValue, RankingItem, SeriesPoint, StatisticsBucket, StatisticsFilters } from "./types";

type SubscriptionInput = {
  trendsOnly?: boolean;
  summaryOnly?: boolean;
  subscriptions: SubscriptionStatisticRow[];
  bills: SubscriptionBillStatisticRow[];
  filters: StatisticsFilters;
  buckets: StatisticsBucket[];
  now: Date;
};

const DAY_MS = 86400000;
const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * 分组键：null 与空字符串归到「未填写」，其它值保留原文。
 * 保留原文才能保证「分组 → 链接 → 列表」回到同一批记录，裁剪会与数据库取值对不上。
 */
function groupValue(value: string | null | undefined, fallback: string) {
  return value ? value : fallback;
}

/** 分布链接必须编码，付款方式可能是中文或包含空格，否则列表读到的是截断值。 */
function subscriptionListHref(params: Record<string, string>) {
  return `/subscriptions?${new URLSearchParams(params).toString()}`;
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  x.setUTCMinutes(0, 0, 0);
  return x;
}

function endOfDay(d: Date) {
  return new Date(startOfDay(d).getTime() + DAY_MS - 1);
}

function isDeletedBy(sub: SubscriptionStatisticRow, at: Date) {
  return sub.deletedAt !== null && sub.deletedAt.getTime() <= at.getTime();
}

/** 是否一次性 / 终身服务 */
function isOneTimeOrLifetime(sub: SubscriptionStatisticRow, at: Date) {
  if (isDeletedBy(sub, at)) return false;
  return sub.billingCycle === "ONE_TIME" || sub.subStatus === "lifetime";
}

/** 期间实际支付（按订阅归集，用于排行） */
function paidBySubscription(from: Date, to: Date, bills: SubscriptionBillStatisticRow[]) {
  const toEnd = endOfDay(to);
  const map = new Map<string, number>();
  for (const bill of bills) {
    if (bill.status !== "paid") continue;
    if (bill.billDate.getTime() < from.getTime() || bill.billDate.getTime() > toEnd.getTime()) continue;
    map.set(bill.assetId, (map.get(bill.assetId) ?? 0) + bill.amount);
  }
  return map;
}

/** 实际付款复用账单口径；摘要不必为单个金额构建完整统计报告。 */
export function subscriptionPaidTotal(bills: SubscriptionBillStatisticRow[], from: Date, to: Date) {
  const end = endOfDay(to).getTime();
  const start = from.getTime();
  let total = 0;
  for (const bill of bills) {
    if (bill.status === "paid" && bill.billDate.getTime() >= start && bill.billDate.getTime() <= end) total += bill.amount;
  }
  return round2(total);
}

export function buildSubscriptionStatistics(input: SubscriptionInput): DomainStatistics {
  const { subscriptions, bills, filters, buckets, now } = input;
  const billsBySubscription = new Map<string, SubscriptionBillStatisticRow[]>();
  for (const bill of bills) {
    const rows = billsBySubscription.get(bill.assetId) ?? [];
    rows.push(bill);
    billsBySubscription.set(bill.assetId, rows);
  }
  const to = filters.to;
  const toEnd = endOfDay(to);

  const actualPaidTrend: SeriesPoint[] = (input.summaryOnly ? [] : buckets).map((b) => {
    const value = [...bills]
      .filter((bill) => bill.status === "paid")
      .filter((bill) => bill.billDate.getTime() >= b.from.getTime() && bill.billDate.getTime() <= b.to.getTime())
      .reduce((sum, bill) => sum + bill.amount, 0);
    return {
      key: b.key,
      label: b.label,
      from: b.from.toISOString(),
      to: b.to.toISOString(),
      values: { value: round2(value) },
    };
  });

  if (input.trendsOnly) return { metrics: [], distributions: [], rankings: [], quality: [], trends: { "actual-paid": actualPaidTrend } };

  // 期间实际支付
  const paidTotal = subscriptionPaidTotal(bills, filters.from, to);

  // 周期估算
  const recurring = subscriptions.filter((s) => isRecurringSubscriptionActive(s, now));
  let monthlyEstimate = 0;
  let annualEstimate = 0;
  for (const sub of recurring) {
    const estimate = estimateSubscriptionCosts({
      price: sub.price,
      billingCycle: sub.billingCycle,
      subStatus: sub.subStatus,
      purchaseDate: sub.purchaseDate,
      nextRenewalDate: sub.nextRenewalDate,
      serviceExpiresAt: sub.serviceExpiresAt,
      subscriptionBills: billsBySubscription.get(sub.id) ?? [],
    });
    monthlyEstimate += estimate.monthly ?? 0;
    annualEstimate += estimate.annual ?? 0;
  }

  // 30 天内待续费（未来 30 天，排除过期/取消/终身/一次性）
  const soonLimit = new Date(now.getTime() + 30 * DAY_MS);
  const forecasts = subscriptions.map(sub => ({ sub,
    forecast: subscriptionPaymentForecast(sub, billsBySubscription.get(sub.id) ?? [], now, soonLimit)
  })).filter(item => item.forecast.count > 0);
  const soonRenewals = forecasts.map(item => item.sub)
    .sort((a, b) => (a.nextRenewalDate?.getTime() ?? 0) - (b.nextRenewalDate?.getTime() ?? 0));
  const forecastCount = forecasts.reduce((sum, item) => sum + item.forecast.count, 0);
  const forecastAmount = forecasts.reduce((sum, item) => sum + item.forecast.amount, 0);
  const unknownForecastCount = forecasts.reduce((sum, item) => sum + item.forecast.unknownCount, 0);

  // 一次性 / 终身服务
  const oneTimeSubs = subscriptions.filter((s) => isOneTimeOrLifetime(s, now));
  const oneTimeInvested = oneTimeSubs.reduce((sum, s) => sum + s.price, 0);

  const yearStart = Date.UTC(now.getUTCFullYear(), 0, 1);
  const allPaid = bills.filter(b => b.status === "paid" && b.billDate.getTime() <= endOfDay(now).getTime());
  const metrics: MetricValue[] = [
    { key: "year-actual-paid", label: "本年实际支付", value: round2(allPaid.filter(b => b.billDate.getTime() >= yearStart).reduce((sum, b) => sum + b.amount, 0)), unit: "currency", basis: "snapshot", asOf: now.toISOString().slice(0, 10) },
    { key: "all-actual-paid", label: "累计已记录付款", value: round2(allPaid.reduce((sum, b) => sum + b.amount, 0)), unit: "currency", basis: "snapshot", asOf: now.toISOString().slice(0, 10) },
    { key: "renewals-unknown-amount-count", label: "续费金额待确认", value: unknownForecastCount, unit: "count", basis: "snapshot", asOf: now.toISOString().slice(0, 10) },
    {
      key: "period-actual-paid",
      label: "期间实际支付",
      value: round2(paidTotal),
      unit: "currency",
      basis: "period",
    },
    {
      key: "monthly-estimate",
      label: "当前服务月均折算",
      value: round2(monthlyEstimate),
      unit: "currency",
      basis: "estimate",
      asOf: now.toISOString().slice(0, 10),
    },
    {
      key: "annual-estimate",
      label: "当前服务年化折算",
      value: round2(annualEstimate),
      unit: "currency",
      basis: "estimate",
      asOf: now.toISOString().slice(0, 10),
    },
    {
      key: "active-count",
      label: "活跃周期订阅数",
      value: recurring.length,
      unit: "count",
      basis: "snapshot",
      asOf: now.toISOString().slice(0, 10),
    },
    {
      key: "renewals-soon-count",
      label: "30 天内待续费",
      value: forecastCount,
      unit: "count",
      basis: "snapshot",
      asOf: now.toISOString().slice(0, 10),
    },
    {
      key: "renewals-soon-amount",
      label: "30 天预计付款（已知金额）",
      value: round2(forecastAmount),
      unit: "currency",
      basis: "estimate",
      asOf: now.toISOString().slice(0, 10),
    },
    {
      key: "one-time-count",
      label: "一次性/终身服务数",
      value: oneTimeSubs.length,
      unit: "count",
      basis: "snapshot",
      asOf: now.toISOString().slice(0, 10),
    },
    {
      key: "one-time-invested",
      label: "一次性/终身服务投入",
      value: round2(oneTimeInvested),
      unit: "currency",
      basis: "snapshot",
      asOf: now.toISOString().slice(0, 10),
    },
  ];

  // 数据质量：活跃周期订阅无任何 paid 账单
  const noPaidBill = recurring.filter((s) => !(billsBySubscription.get(s.id) ?? []).some(b => b.status === "paid"));
  const quality = [];
  if (unknownForecastCount > 0) quality.push({ code: "unknown-renewal-price", domain: "subscriptions" as const,
    count: unknownForecastCount, message: `${unknownForecastCount} 项预计付款金额待确认，未计入已知付款金额`, href: "/subscriptions" });
  if (noPaidBill.length > 0) {
    quality.push({
      code: "no-paid-bill",
      domain: "subscriptions" as const,
      count: noPaidBill.length,
      message: `${noPaidBill.length} 个活跃订阅缺少账单记录，仅展示周期估算`,
      href: "/subscriptions",
    });
  }

  if (input.summaryOnly) return { metrics, quality, trends: {}, distributions: [], rankings: [] };

  // 分布：计费周期、来源、付款方式（活跃订阅数量）
  const cycleCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const paymentCounts = new Map<string, number>();
  for (const sub of recurring) {
    const cycle = groupValue(sub.billingCycle, "UNKNOWN");
    cycleCounts.set(cycle, (cycleCounts.get(cycle) ?? 0) + 1);
    const source = groupValue(sub.subscriptionSource, "unknown");
    sourceCounts.set(source, (sourceCounts.get(source) ?? 0) + 1);
    const payment = groupValue(sub.paymentMethod, "unknown");
    paymentCounts.set(payment, (paymentCounts.get(payment) ?? 0) + 1);
  }
  const distributions = [
    ...[...cycleCounts.entries()].map(([key, count]) => ({
      key: `cycle-${key}`,
      name: key,
      label: billingCycleLabel[key] ?? (key === "UNKNOWN" ? "未填写" : key),
      value: count,
      count,
      // 分布只统计活跃周期订阅，链接必须带上同样的状态限制，否则点开后混入暂停/买断/未开始。
      href: subscriptionListHref({ status: "ACTIVE", billingCycle: key }),
    })),
    ...[...sourceCounts.entries()].map(([key, count]) => ({
      key: `source-${key}`,
      name: key,
      label: subscriptionSourceLabel[key] ?? (key === "unknown" ? "未填写" : key),
      value: count,
      count,
      href: subscriptionListHref({ status: "ACTIVE", subscriptionSource: key }),
    })),
    ...[...paymentCounts.entries()].map(([key, count]) => ({
      key: `payment-${key}`,
      name: key,
      label: key === "unknown" ? "未填写" : key,
      value: count,
      count,
      href: subscriptionListHref({ status: "ACTIVE", paymentMethod: key }),
    })),
  ];

  // 排行
  const rankings: RankingItem[] = [];

  const paidMap = paidBySubscription(filters.from, to, bills);
  const topPaid = [...paidMap.entries()]
    .map(([id, value]) => ({ sub: subscriptions.find((s) => s.id === id)!, value }))
    .filter((item) => item.sub)
    .sort((x, y) => y.value - x.value)
    .slice(0, 5);
  if (topPaid.length > 0) {
    rankings.push({ key: "top-actual-paid", title: "期间实际支付最高", value: 0, unit: "currency", href: "/subscriptions", subtitle: "区间内已支付账单" });
    for (const item of topPaid) {
      rankings.push({
        key: `top-actual-paid-${item.sub.id}`,
        title: item.sub.deletedAt ? `${item.sub.name}（已删除）` : item.sub.name,
        value: round2(item.value),
        unit: "currency",
        subtitle: "期间实际支付",
        href: item.sub.deletedAt ? "/trash" : `/assets/${item.sub.id}`,
      });
    }
  }

  const estimatedSubs = recurring
    .map((s) => ({
      sub: s,
      annual: estimateSubscriptionCosts({
        price: s.price,
        billingCycle: s.billingCycle,
        purchaseDate: s.purchaseDate,
        nextRenewalDate: s.nextRenewalDate,
        serviceExpiresAt: s.serviceExpiresAt,
        subscriptionBills: billsBySubscription.get(s.id) ?? [],
      }).annual ?? 0,
    }))
    .sort((x, y) => y.annual - x.annual)
    .slice(0, 5);
  if (estimatedSubs.length > 0) {
    rankings.push({ key: "top-estimated", title: "年度估算最高", value: 0, unit: "currency", href: "/subscriptions?status=ACTIVE", subtitle: "当前活跃周期订阅，按现有账单或参考金额折算" });
    for (const item of estimatedSubs) {
      rankings.push({
        key: `top-estimated-${item.sub.id}`,
        title: item.sub.name,
        value: round2(item.annual),
        unit: "currency",
        subtitle: "年度估算",
        href: `/assets/${item.sub.id}`,
      });
    }
  }

  if (soonRenewals.length > 0) {
    rankings.push({ key: "upcoming-renewals", title: "即将续费", value: 0, unit: "currency", href: "/subscriptions?status=UPCOMING", subtitle: "未来 30 天内" });
    for (const { sub, forecast } of forecasts) {
      rankings.push({
        key: `upcoming-renewals-${sub.id}`,
        title: sub.name,
        value: round2(forecast.amount),
        valueLabel: forecast.unknownCount ? "金额待确认" : undefined,
        unit: "currency",
        subtitle: forecast.unknownCount ? "预计付款 · 金额待确认" : "未来 30 天内预计付款",
        href: `/assets/${sub.id}`,
      });
    }
  }


  return {
    metrics,
    trends: { "actual-paid": actualPaidTrend },
    distributions,
    rankings,
    quality,
  };
}
