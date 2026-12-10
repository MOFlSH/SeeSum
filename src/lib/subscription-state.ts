/** Shared subscription rules for lists, statistics, details and reminders. */
import { signedDaysBetween } from "./date";

export type SubscriptionStateInput = {
  status?: string | null;
  subStatus?: string | null;
  billingCycle?: string | null;
  purchaseDate?: Date | string | null;
  deletedAt?: Date | string | null;
  autoRenew?: boolean | null;
  renewalMode?: string | null;
  renewalPrice?: number | null;
  nextRenewalDate?: Date | string | null;
  serviceExpiresAt?: Date | string | null;
  upcomingBills?: ForecastBill[];
};

export type RenewalMode = "auto" | "manual" | "stop";

export const renewalModeLabels: Record<RenewalMode, string> = {
  auto: "自动续费", manual: "手动续费", stop: "不再续费"
};

export function renewalModeOf(sub: SubscriptionStateInput): RenewalMode {
  if (sub.renewalMode === "auto" || sub.renewalMode === "manual" || sub.renewalMode === "stop") return sub.renewalMode;
  return sub.subStatus === "cancelled" ? "stop" : sub.autoRenew ? "auto" : "manual";
}

export function isRecurringSubscriptionActive(sub: SubscriptionStateInput, now = new Date()) {
  if (sub.deletedAt || (sub.status && sub.status !== "ACTIVE")) return false;
  // 与其它订阅日期判断一致：按自然日粒度，避免当天的时分秒决定「是否已开始」。
  if (sub.purchaseDate && (signedDaysBetween(now, sub.purchaseDate) ?? 0) > 0) return false;
  if (sub.billingCycle === "ONE_TIME") return false;
  return !["paused", "cancelled", "expired", "lifetime"].includes(sub.subStatus ?? "active");
}

export function hasRenewalPlan(sub: SubscriptionStateInput, now = new Date()) {
  return isRecurringSubscriptionActive(sub, now) && renewalModeOf(sub) !== "stop";
}

/** 自动续费：仍保有续费安排，且续费方式是自动。 */
export function isAutoRenewPlan(sub: SubscriptionStateInput, now = new Date()) {
  return hasRenewalPlan(sub, now) && renewalModeOf(sub) === "auto";
}

export type ForecastBill = { billDate: Date | string; amount: number; status?: string | null };

/** Explicit upcoming bills take precedence over the separately confirmed renewal quote. */
export function subscriptionPaymentForecast(sub: SubscriptionStateInput, bills: ForecastBill[], from: Date, to: Date) {
  if (!hasRenewalPlan(sub, from)) return { count: 0, amount: 0, unknownCount: 0 };
  const start = new Date(from); start.setHours(0, 0, 0, 0);
  const end = new Date(to); end.setHours(23, 59, 59, 999);
  const inRange = (date: Date | string) => {
    const time = new Date(date).getTime();
    return time >= start.getTime() && time <= end.getTime();
  };
  const pending = bills.filter(b => b.status === "upcoming");
  if (pending.length) {
    const upcoming = pending.filter(b => inRange(b.billDate));
    return { count: upcoming.length, amount: upcoming.reduce((sum, b) => sum + b.amount, 0), unknownCount: 0 };
  }
  if (!sub.nextRenewalDate || !inRange(sub.nextRenewalDate)) return { count: 0, amount: 0, unknownCount: 0 };
  return { count: 1, amount: sub.renewalPrice ?? 0, unknownCount: sub.renewalPrice == null ? 1 : 0 };
}

/**
 * 订阅业务状态与资产状态的唯一映射。
 * 写入方（创建、更新、列表操作）共用这一处，避免 subStatus 说暂停、asset.status 说在用的分叉。
 */
export function assetStatusForSubscriptionStatus(subStatus?: string | null): "ACTIVE" | "RETIRED" {
  return subStatus === "paused" || subStatus === "cancelled" || subStatus === "expired" ? "RETIRED" : "ACTIVE";
}

/** 一次性买断或永久权益：没有续费周期，也不会随日期到期。 */
export function isPermanentService(sub: SubscriptionStateInput) {
  return sub.billingCycle === "ONE_TIME" || sub.subStatus === "lifetime";
}

/** 首次启用日期在未来：订阅尚未开始。 */
export function isServiceNotStarted(sub: SubscriptionStateInput, now = new Date()) {
  if (!sub.purchaseDate) return false;
  const days = signedDaysBetween(now, sub.purchaseDate);
  return days !== null && days > 0;
}

/**
 * 权益是否已经到期（按日粒度）。
 * - 明确的 expired 业务状态视为已到期；
 * - serviceExpiresAt 早于今天视为已到期；
 * - 暂停不是到期，永久权益没有到期日，未开始的订阅也不算到期。
 * 这里只回答「权益期限」问题，不改变持久化的服务状态。
 */
export function isServiceCoverageEnded(sub: SubscriptionStateInput, now = new Date()) {
  if (sub.deletedAt || isPermanentService(sub)) return false;
  if (isServiceNotStarted(sub, now)) return false;
  if (sub.subStatus === "paused") return false;
  if (sub.subStatus === "expired") return true;
  if (!sub.serviceExpiresAt) return false;
  const days = signedDaysBetween(now, sub.serviceExpiresAt);
  return days !== null && days < 0;
}

function plannedPayment(sub: SubscriptionStateInput, bills?: ForecastBill[]) {
  return nextSubscriptionPayment(sub, bills ?? sub.upcomingBills ?? []);
}

/** 付款逾期：仍有续费安排，但预计付款日期已经过去。这是付款问题，与权益期限无关。 */
export function isSubscriptionPaymentOverdue(sub: SubscriptionStateInput, bills?: ForecastBill[], now = new Date()) {
  if (!hasRenewalPlan(sub, now)) return false;
  const { date } = plannedPayment(sub, bills);
  if (!date) return false;
  const days = signedDaysBetween(now, date);
  return days !== null && days < 0;
}

/** 付款即将到期：今天到 30 天内需要付款。 */
export function isSubscriptionPaymentUpcoming(sub: SubscriptionStateInput, bills?: ForecastBill[], now = new Date()) {
  if (!hasRenewalPlan(sub, now)) return false;
  const { date } = plannedPayment(sub, bills);
  if (!date) return false;
  const days = signedDaysBetween(now, date);
  return days !== null && days >= 0 && days <= 30;
}

/** 服务已停用：暂停、取消或资产状态停用，但权益尚未到期（到期归入「已过期」）。 */
export function isSubscriptionServiceStopped(sub: SubscriptionStateInput, now = new Date()) {
  if (sub.deletedAt || isServiceCoverageEnded(sub, now) || isServiceNotStarted(sub, now)) return false;
  if (isPermanentService(sub)) return Boolean(sub.status && sub.status !== "ACTIVE");
  return !isRecurringSubscriptionActive(sub, now);
}

export type SubscriptionServiceState = "in-use" | "permanent" | "stopped" | "scheduled";

/**
 * 服务的有效状态：列表、详情和操作菜单共用这一处判定。
 * 业务状态优先、资产状态兜底——旧记录可能 subStatus 为空而 asset.status 早已是 RETIRED，
 * 这类记录必须按「已停用」处理并直接提供恢复，而不是显示暂停。
 */
export function subscriptionServiceState(sub: SubscriptionStateInput, now = new Date()): SubscriptionServiceState {
  if (sub.deletedAt) return "stopped";
  if (isPermanentService(sub)) return sub.status === "ACTIVE" ? "permanent" : "stopped";
  // 首次启用日期在未来：没有「暂停/恢复」可做，等它自然开始。
  if (isServiceNotStarted(sub, now)) return "scheduled";
  return isRecurringSubscriptionActive(sub, now) ? "in-use" : "stopped";
}

/**
 * 菜单可用的状态操作：列表与详情共用。
 * 只有真正在用（含一次性买断在用）才可暂停；已停用（含旧记录）才可恢复；
 * 未开始与永久权益不提供这两个操作，避免把 lifetime 覆盖成 paused。
 */
export function subscriptionServiceActions(sub: SubscriptionStateInput, now = new Date()) {
  const state = subscriptionServiceState(sub, now);
  const lifetime = sub.subStatus === "lifetime";
  return {
    canPause: !lifetime && (state === "in-use" || state === "permanent"),
    canResume: !lifetime && state === "stopped"
  };
}

export type SubscriptionStatusFilter =
  | "ACTIVE" | "UPCOMING" | "OVERDUE" | "EXPIRED" | "RETIRED" | "NOT_STARTED";

/**
 * 列表状态筛选的唯一入口：顶部数量、下拉筛选与结果列表都走这里，
 * 保证「订阅中」「付款逾期」「已过期」「已停用」各自只表达一件事。
 */
export function matchesSubscriptionStatusFilter(
  sub: SubscriptionStateInput,
  filter: string,
  now = new Date(),
  bills?: ForecastBill[]
) {
  switch (filter as SubscriptionStatusFilter | "") {
    case "":
      return true;
    case "ACTIVE":
      return isRecurringSubscriptionActive(sub, now);
    case "UPCOMING":
      return isSubscriptionPaymentUpcoming(sub, bills, now);
    case "OVERDUE":
      return isSubscriptionPaymentOverdue(sub, bills, now);
    case "EXPIRED":
      return isServiceCoverageEnded(sub, now);
    case "RETIRED":
      return isSubscriptionServiceStopped(sub, now);
    case "NOT_STARTED":
      return !sub.deletedAt && isServiceNotStarted(sub, now);
    default:
      return true;
  }
}

export type SubscriptionStatusTone = "active" | "trialing" | "permanent" | "expired" | "muted";

/**
 * 状态标签的语气（用于徽标配色），判定顺序与 subscriptionStatusLabel 保持一致。
 * 与标签同源，避免出现「标题写已过期、信息区写已停用」这类分叉。
 */
export function subscriptionStatusTone(sub: SubscriptionStateInput, now = new Date()): SubscriptionStatusTone {
  if (isServiceNotStarted(sub, now)) return "muted";
  if (sub.billingCycle === "ONE_TIME") return sub.status === "ACTIVE" ? "active" : "muted";
  if (sub.subStatus === "paused" || sub.subStatus === "cancelled") return "muted";
  if (sub.subStatus === "lifetime") return "permanent";
  if (sub.subStatus === "expired" || isServiceCoverageEnded(sub, now)) return "expired";
  // 业务状态为空但资产状态已停用的旧记录：标签是「已停用」，语气也必须一致。
  if (sub.status && sub.status !== "ACTIVE") return "muted";
  return sub.subStatus === "trialing" ? "trialing" : "active";
}

export function subscriptionStatusLabel(sub: SubscriptionStateInput, now = new Date()) {
  if (isServiceNotStarted(sub, now)) return "未开始";
  if (sub.billingCycle === "ONE_TIME") return sub.status === "ACTIVE" ? "使用中" : "已停用";
  if (sub.subStatus === "paused") return "已暂停";
  if (sub.subStatus === "cancelled") return "已取消";
  if (sub.subStatus === "lifetime") return "永久权益";
  if (sub.subStatus === "expired" || isServiceCoverageEnded(sub, now)) return "已到期";
  if (sub.status && sub.status !== "ACTIVE") return "已停用";
  return sub.subStatus === "trialing" ? "试用中" : "订阅中";
}

export function nextSubscriptionPayment(sub: SubscriptionStateInput, bills = sub.upcomingBills ?? []) {
  const bill = bills.filter(b => b.status === "upcoming")
    .sort((a, b) => new Date(a.billDate).getTime() - new Date(b.billDate).getTime())[0];
  return bill ? { date: bill.billDate, amount: bill.amount, source: "bill" as const }
    : { date: sub.nextRenewalDate ?? null, amount: sub.renewalPrice ?? null, source: "plan" as const };
}
