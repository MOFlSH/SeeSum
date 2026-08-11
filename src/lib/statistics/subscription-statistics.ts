/**
 * 订阅服务统计纯计算
 *
 * 口径：
 * - 实际支付仅来自 billDate 在范围内且 status === "paid" 的账单；
 * - 周期估算复用 estimateSubscriptionCosts（最近完整 paid 周期优先）；
 * - ONE_TIME / lifetime / cancelled / expired 不进入周期估算；
 * - 30 天内待续费仅统计未来 30 天内到期的有效周期订阅。
 */
import { estimateSubscriptionCosts } from "@/lib/subscription-cost";
import type { SubscriptionBillStatisticRow, SubscriptionStatisticRow } from "./test-fixtures";
import type { DomainStatistics, MetricValue, RankingItem, SeriesPoint, StatisticsBucket, StatisticsFilters } from "./types";

type SubscriptionInput = {
  subscriptions: SubscriptionStatisticRow[];
  bills: SubscriptionBillStatisticRow[];
  filters: StatisticsFilters;
  buckets: StatisticsBucket[];
  now: Date;
};

const DAY_MS = 86400000;
const round2 = (value: number) => Math.round(value * 100) / 100;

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

/** 是否计入周期估算：ACTIVE 且非 ONE_TIME、非 cancelled/expired/lifetime */
function isRecurringActive(sub: SubscriptionStatisticRow, at: Date) {
  if (isDeletedBy(sub, at)) return false;
  if (sub.status !== "ACTIVE") return false;
  if (sub.billingCycle === "ONE_TIME") return false;
  if (sub.subStatus === "cancelled" || sub.subStatus === "expired" || sub.subStatus === "lifetime") return false;
  return true;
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

export function buildSubscriptionStatistics(input: SubscriptionInput): DomainStatistics {
  const { subscriptions, bills, filters, buckets, now } = input;
  const to = filters.to;
  const toEnd = endOfDay(to);

  // 期间实际支付
  const paidTotal = [...bills]
    .filter((b) => b.status === "paid")
    .filter((b) => b.billDate.getTime() >= filters.from.getTime() && b.billDate.getTime() <= toEnd.getTime())
    .reduce((sum, b) => sum + b.amount, 0);

  // 周期估算
  const recurring = subscriptions.filter((s) => isRecurringActive(s, to));
  let monthlyEstimate = 0;
  let annualEstimate = 0;
  for (const sub of recurring) {
    const estimate = estimateSubscriptionCosts({
      price: sub.price,
      billingCycle: sub.billingCycle,
      purchaseDate: sub.purchaseDate,
      nextRenewalDate: sub.nextRenewalDate,
      subscriptionBills: bills.filter((b) => b.assetId === sub.id),
    });
    monthlyEstimate += estimate.monthly ?? 0;
    annualEstimate += estimate.annual ?? 0;
  }

  // 30 天内待续费（未来 30 天，排除过期/取消/终身/一次性）
  const soonLimit = new Date(now.getTime() + 30 * DAY_MS);
  const soonRenewals = subscriptions
    .filter((s) => isRecurringActive(s, to))
    .filter((s) => s.nextRenewalDate && s.nextRenewalDate.getTime() > now.getTime() && s.nextRenewalDate.getTime() <= soonLimit.getTime())
    .sort((a, b) => (a.nextRenewalDate?.getTime() ?? 0) - (b.nextRenewalDate?.getTime() ?? 0));

  // 一次性 / 终身服务
  const oneTimeSubs = subscriptions.filter((s) => isOneTimeOrLifetime(s, to));
  const oneTimeInvested = oneTimeSubs.reduce((sum, s) => sum + s.price, 0);

  const metrics: MetricValue[] = [
    {
      key: "period-actual-paid",
      label: "期间实际支付",
      value: round2(paidTotal),
      unit: "currency",
      basis: "period",
    },
    {
      key: "monthly-estimate",
      label: "月度周期估算",
      value: round2(monthlyEstimate),
      unit: "currency",
      basis: "estimate",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "annual-estimate",
      label: "年度周期估算",
      value: round2(annualEstimate),
      unit: "currency",
      basis: "estimate",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "active-count",
      label: "活跃周期订阅数",
      value: recurring.length,
      unit: "count",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "renewals-soon-count",
      label: "30 天内待续费",
      value: soonRenewals.length,
      unit: "count",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "renewals-soon-amount",
      label: "30 天内待续费金额",
      value: round2(soonRenewals.reduce((sum, s) => sum + s.price, 0)),
      unit: "currency",
      basis: "estimate",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "one-time-count",
      label: "一次性/终身服务数",
      value: oneTimeSubs.length,
      unit: "count",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
    {
      key: "one-time-invested",
      label: "一次性/终身服务投入",
      value: round2(oneTimeInvested),
      unit: "currency",
      basis: "snapshot",
      asOf: to.toISOString().slice(0, 10),
    },
  ];

  // 实际支付趋势（按账单日期）
  const actualPaidTrend: SeriesPoint[] = buckets.map((b) => {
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

  // 分布：计费周期、来源、付款方式（活跃订阅数量）
  const cycleCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const paymentCounts = new Map<string, number>();
  for (const sub of recurring) {
    const cycle = sub.billingCycle ?? "UNKNOWN";
    cycleCounts.set(cycle, (cycleCounts.get(cycle) ?? 0) + 1);
    const source = sub.subscriptionSource ?? "unknown";
    sourceCounts.set(source, (sourceCounts.get(source) ?? 0) + 1);
    const payment = sub.paymentMethod ?? "unknown";
    paymentCounts.set(payment, (paymentCounts.get(payment) ?? 0) + 1);
  }
  const distributions = [
    ...[...cycleCounts.entries()].map(([key, count]) => ({
      key: `cycle-${key}`,
      name: key,
      value: count,
      count,
      href: `/subscriptions?billingCycle=${key}`,
    })),
    ...[...sourceCounts.entries()].map(([key, count]) => ({
      key: `source-${key}`,
      name: key,
      value: count,
      count,
      href: `/subscriptions?subscriptionSource=${key}`,
    })),
    ...[...paymentCounts.entries()].map(([key, count]) => ({
      key: `payment-${key}`,
      name: key,
      value: count,
      count,
      href: `/subscriptions?paymentMethod=${key}`,
    })),
  ];

  // 排行
  const rankings: RankingItem[] = [];

  const paidMap = paidBySubscription(filters.from, to, bills);
  const topPaid = [...paidMap.entries()]
    .map(([id, value]) => ({ sub: subscriptions.find((s) => s.id === id)!, value }))
    .filter((item) => item.sub && !isDeletedBy(item.sub, to))
    .sort((x, y) => y.value - x.value)
    .slice(0, 5);
  if (topPaid.length > 0) {
    rankings.push({ key: "top-actual-paid", title: "期间实际支付最高", value: 0, unit: "currency", href: "/subscriptions", subtitle: "区间内已支付账单" });
    for (const item of topPaid) {
      rankings.push({
        key: `top-actual-paid-${item.sub.id}`,
        title: item.sub.name,
        value: round2(item.value),
        unit: "currency",
        subtitle: "期间实际支付",
        href: `/assets/${item.sub.id}`,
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
        subscriptionBills: bills.filter((b) => b.assetId === s.id),
      }).annual ?? 0,
    }))
    .sort((x, y) => y.annual - x.annual)
    .slice(0, 5);
  if (estimatedSubs.length > 0) {
    rankings.push({ key: "top-estimated", title: "年度估算最高", value: 0, unit: "currency", href: "/subscriptions", subtitle: "当前活跃周期订阅" });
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
    rankings.push({ key: "upcoming-renewals", title: "即将续费", value: 0, unit: "currency", href: "/subscriptions", subtitle: "未来 30 天内" });
    for (const sub of soonRenewals) {
      rankings.push({
        key: `upcoming-renewals-${sub.id}`,
        title: sub.name,
        value: round2(sub.price),
        unit: "currency",
        subtitle: `续费日 ${sub.nextRenewalDate?.toISOString().slice(0, 10)}`,
        href: `/assets/${sub.id}`,
      });
    }
  }

  // 数据质量：活跃周期订阅无任何 paid 账单
  const noPaidBill = recurring.filter((s) => !bills.some((b) => b.assetId === s.id && b.status === "paid"));
  const quality = [];
  if (noPaidBill.length > 0) {
    quality.push({
      code: "no-paid-bill",
      domain: "subscriptions" as const,
      count: noPaidBill.length,
      message: `${noPaidBill.length} 个活跃订阅缺少账单记录，仅展示周期估算`,
      href: "/subscriptions",
    });
  }

  return {
    metrics,
    trends: { "actual-paid": actualPaidTrend },
    distributions,
    rankings,
    quality,
  };
}
