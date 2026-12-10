/**
 * 订阅系统提醒事实（首页「近期事项」与提醒中心共用）
 *
 * 付款与权益到期是两件独立的事：
 * - 付款事实来自待付账单或预计付款日期，只属于仍在续费安排中的订阅；
 * - 权益事实来自 serviceExpiresAt，停止续费后已有的权益仍然有效，仍要提醒；
 * - 两者落在同一天时只表达一次（沿用首页既有规则），优先付款。
 * 调用方各自决定展示窗口与文案，规则本身只在这里维护一份。
 */
import { signedDaysBetween } from "./date";
import { hasRenewalPlan, nextSubscriptionPayment, type ForecastBill, type SubscriptionStateInput } from "./subscription-state";

/** 未来事项默认展示窗口（天）。 */
export const SUBSCRIPTION_UPCOMING_DAYS = 30;
/** 权益到期后的保留天数。 */
export const SUBSCRIPTION_COVERAGE_RETENTION_DAYS = 7;

export type SubscriptionReminderSource = SubscriptionStateInput & {
  id: string;
  name: string;
  serviceExpiresAt?: Date | string | null;
  subscriptionBills?: ForecastBill[];
};

export type SubscriptionPaymentFact = {
  date: Date | string;
  amount: number | null;
  unknownAmount: boolean;
};

export type SubscriptionCoverageFact = { date: Date | string };

export type SubscriptionReminderFacts = {
  payment: SubscriptionPaymentFact | null;
  coverage: SubscriptionCoverageFact | null;
};

function sameDay(a: Date | string, b: Date | string) {
  return signedDaysBetween(a, b) === 0;
}

/**
 * 权益到期只对「在用且非永久」的订阅有意义。
 * 暂停、取消、已到期、一次性买断、永久权益都不再产生新的权益到期事实。
 */
function coverageFact(sub: SubscriptionReminderSource, payment: SubscriptionPaymentFact | null) {
  if (sub.deletedAt || sub.status !== "ACTIVE") return null;
  if (sub.billingCycle === "ONE_TIME" || sub.subStatus === "lifetime") return null;
  if (sub.subStatus === "paused" || sub.subStatus === "cancelled" || sub.subStatus === "expired") return null;
  if (!sub.serviceExpiresAt) return null;
  if (payment && sameDay(payment.date, sub.serviceExpiresAt)) return null;
  return { date: sub.serviceExpiresAt };
}

export function buildSubscriptionReminderFacts(
  sub: SubscriptionReminderSource,
  now = new Date()
): SubscriptionReminderFacts {
  if (sub.deletedAt) return { payment: null, coverage: null };

  let payment: SubscriptionPaymentFact | null = null;
  if (hasRenewalPlan(sub, now)) {
    const next = nextSubscriptionPayment(sub, sub.subscriptionBills ?? []);
    if (next.date) payment = { date: next.date, amount: next.amount ?? null, unknownAmount: next.amount == null };
  }

  return { payment, coverage: coverageFact(sub, payment) };
}
