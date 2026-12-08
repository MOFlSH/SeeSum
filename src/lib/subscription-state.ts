/** Shared subscription rules for lists, statistics, details and reminders. */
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
  if (sub.purchaseDate && new Date(sub.purchaseDate).getTime() > now.getTime()) return false;
  if (sub.billingCycle === "ONE_TIME") return false;
  return !["paused", "cancelled", "expired", "lifetime"].includes(sub.subStatus ?? "active");
}

export function hasRenewalPlan(sub: SubscriptionStateInput, now = new Date()) {
  return isRecurringSubscriptionActive(sub, now) && renewalModeOf(sub) !== "stop";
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

export function subscriptionStatusLabel(sub: SubscriptionStateInput, now = new Date()) {
  if (sub.purchaseDate && new Date(sub.purchaseDate).getTime() > now.getTime()) return "未开始";
  const labels: Record<string, string> = { active: "订阅中", trialing: "试用中", paused: "已暂停", cancelled: "已取消", expired: "已到期", lifetime: "永久权益" };
  if (sub.billingCycle === "ONE_TIME") return sub.status === "ACTIVE" ? "使用中" : "已停用";
  return labels[sub.subStatus ?? ""] ?? (sub.status === "ACTIVE" ? "订阅中" : "已停用");
}

export function nextSubscriptionPayment(sub: SubscriptionStateInput, bills = sub.upcomingBills ?? []) {
  const bill = bills.filter(b => b.status === "upcoming")
    .sort((a, b) => new Date(a.billDate).getTime() - new Date(b.billDate).getTime())[0];
  return bill ? { date: bill.billDate, amount: bill.amount, source: "bill" as const }
    : { date: sub.nextRenewalDate ?? null, amount: sub.renewalPrice ?? null, source: "plan" as const };
}
