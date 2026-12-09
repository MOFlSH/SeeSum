import type { GameAddOnExpiryFact } from "@/lib/games/add-on-expiry";
import { signedDaysBetween } from "@/lib/date";
import { compareDashboardInsightItems, type DashboardInsightItem } from "@/lib/dashboard-insight-dismissal";
import { hasRenewalPlan, nextSubscriptionPayment, type ForecastBill, type SubscriptionStateInput } from "@/lib/subscription-state";

export const DASHBOARD_UPCOMING_DAYS = 30;
export const DASHBOARD_RECENT_EXPIRY_DAYS = 7;

type WarrantySource = {
  id: string; name: string; status: string;
  warrantyExpireDate: Date | string | null;
};
type SubscriptionSource = SubscriptionStateInput & {
  id: string; name: string;
  serviceExpiresAt?: Date | string | null;
  subscriptionBills?: ForecastBill[];
};
type ReminderSource = {
  id: string; title: string; type: string; status: string; date: Date | string;
  assetId: string | null;
  asset?: { id: string; name: string; deletedAt?: Date | string | null } | null;
};

export type DashboardRecentItems = {
  items: DashboardInsightItem[];
  nextItem: DashboardInsightItem | null;
  endedWarranties: DashboardInsightItem[];
};

function dateKey(value: Date | string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Build current facts only. Historical warranties stay available without occupying the alert list. */
export function buildDashboardRecentItems({ assets, subscriptions, reminders = [], gameAddOns = [], now }: {
  assets: WarrantySource[];
  gameAddOns?: GameAddOnExpiryFact[];
  subscriptions: SubscriptionSource[];
  reminders?: ReminderSource[];
  now: Date;
}): DashboardRecentItems {
  const candidates: DashboardInsightItem[] = [];
  const endedWarranties: DashboardInsightItem[] = [];

  for (const asset of assets) {
    if (asset.status !== "ACTIVE" || !asset.warrantyExpireDate) continue;
    const daysRemaining = signedDaysBetween(now, asset.warrantyExpireDate);
    if (daysRemaining === null) continue;
    const item: DashboardInsightItem = {
      id: `${daysRemaining < 0 ? "overdue-warranty" : "warranty"}-${asset.id}`,
      assetId: asset.id, title: asset.name,
      type: daysRemaining < 0 ? "保修逾期" : "保修到期",
      date: dateKey(asset.warrantyExpireDate), daysRemaining, href: `/assets/${asset.id}`
    };
    if (daysRemaining < 0) endedWarranties.push(item);
    if (daysRemaining >= -DASHBOARD_RECENT_EXPIRY_DAYS) candidates.push(item);
  }

  for (const sub of subscriptions) {
    const payment = nextSubscriptionPayment(sub, sub.subscriptionBills);
    const hasPayment = hasRenewalPlan(sub, now) && payment.date;
    if (hasPayment && payment.date) {
      const daysRemaining = signedDaysBetween(now, payment.date);
      if (daysRemaining !== null) candidates.push({
        id: `${daysRemaining < 0 ? "overdue-renewal" : "renewal"}-${sub.id}`,
        assetId: sub.id, title: sub.name, type: daysRemaining < 0 ? "续费逾期" : "即将续费",
        date: dateKey(payment.date), daysRemaining, amount: payment.amount ?? undefined, href: `/assets/${sub.id}`
      });
    }
    // Coverage remains meaningful when renewal is stopped. A payment on the same date already represents it.
    if (sub.deletedAt || sub.status !== "ACTIVE" || sub.subStatus === "expired" || sub.subStatus === "lifetime"
      || sub.billingCycle === "ONE_TIME" || !sub.serviceExpiresAt) continue;
    if (hasPayment && payment.date && dateKey(payment.date) === dateKey(sub.serviceExpiresAt)) continue;
    const daysRemaining = signedDaysBetween(now, sub.serviceExpiresAt);
    if (daysRemaining === null || daysRemaining < -DASHBOARD_RECENT_EXPIRY_DAYS) continue;
    candidates.push({ id: `coverage-${sub.id}`, assetId: sub.id, title: sub.name,
      type: daysRemaining < 0 ? "权益已到期" : "权益到期", date: dateKey(sub.serviceExpiresAt), daysRemaining, href: `/assets/${sub.id}` });
  }

  for (const reminder of reminders) {
    if (reminder.status !== "OPEN" || !["CUSTOM", "MAINTENANCE"].includes(reminder.type)) continue;
    const daysRemaining = signedDaysBetween(now, reminder.date);
    if (daysRemaining === null) continue;
    const asset = reminder.asset && !reminder.asset.deletedAt ? reminder.asset : null;
    candidates.push({ id: `reminder-${reminder.id}`, reminderId: reminder.id, assetId: reminder.assetId,
      assetName: asset?.name, title: reminder.title, type: "用户提醒", date: dateKey(reminder.date), daysRemaining,
      href: asset ? `/assets/${asset.id}` : "/reminders" });
  }

  for (const item of gameAddOns) {
    const daysRemaining = signedDaysBetween(now, item.expiresAt);
    if (daysRemaining == null || daysRemaining < -DASHBOARD_RECENT_EXPIRY_DAYS) continue;
    candidates.push({ id: `game-addon-expiry-${item.id}`, assetId: null, title: `${item.gameTitle} · ${item.name}`,
      type: daysRemaining < 0 ? "权益已到期" : "权益到期", date: dateKey(item.expiresAt), daysRemaining, href: `/games/${item.gameId}#game-addon-${item.id}` });
  }

  const items = candidates.filter(item => item.daysRemaining <= DASHBOARD_UPCOMING_DAYS).sort(compareDashboardInsightItems);
  const nextItem = candidates.filter(item => item.daysRemaining > DASHBOARD_UPCOMING_DAYS)
    .sort((a, b) => a.daysRemaining - b.daysRemaining || a.id.localeCompare(b.id))[0] ?? null;
  endedWarranties.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return { items, nextItem, endedWarranties };
}
