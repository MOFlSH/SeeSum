import { type ForecastBill } from "@/lib/subscription-state";
import { reminderTypeLabel } from "@/lib/format";

import { signedDaysBetween } from "@/lib/date";
import type { GameAddOnExpiryFact } from "@/lib/games/add-on-expiry";
import {
  buildSubscriptionReminderFacts,
  SUBSCRIPTION_COVERAGE_RETENTION_DAYS,
  SUBSCRIPTION_UPCOMING_DAYS,
} from "@/lib/subscription-reminders";

const UPCOMING_WINDOW_DAYS = SUBSCRIPTION_UPCOMING_DAYS;

type ReminderAsset = {
  id: string;
  name: string;
};

type ReminderRecord = {
  id: string;
  title: string;
  type: string;
  date: Date | string;
  status: string;
  assetId?: string | null;
  asset?: ReminderAsset | null;
};

const systemReminderTypes = new Set(["SUBSCRIPTION_RENEWAL", "WARRANTY_EXPIRY"]);

export function isSystemReminderType(type: string) {
  return systemReminderTypes.has(type);
}

type ReminderSourceAsset = {
  id: string;
  name: string;
  isSubscription: boolean;
  status: string;
  price: number;
  billingCycle?: string | null;
  nextRenewalDate?: Date | string | null;
  warrantyExpireDate?: Date | string | null;
  subStatus?: string | null;
  renewalMode?: string | null;
  autoRenew?: boolean | null;
  purchaseDate?: Date | string | null;
  serviceExpiresAt?: Date | string | null;
  subscriptionBills?: ForecastBill[];
};

export type ReminderCenterItem = {
  id: string;
  recordId?: string;
  dismissKey?: string;
  title: string;
  assetName: string;
  typeLabel: string;
  date: Date;
  statusLabel: string;
  href?: string;
  daysRemaining: number;
  urgency: "overdue" | "today" | "upcoming" | "normal";
  source: "system" | "manual";
};

function startOfDay(value: Date | string) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

/** 统一按自然日粒度计算剩余天数，避免时分秒与夏令时造成的偏差。 */
function daysUntil(value: Date | string, today: Date) {
  return signedDaysBetween(today, value);
}

function urgencyFromDays(days: number) {
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return "upcoming";
}

function statusText(days: number) {
  if (days < 0) return `已逾期 ${Math.abs(days)} 天`;
  if (days === 0) return "今天";
  return `剩余 ${days} 天`;
}

export function buildReminderCenterItems({
  today = new Date(),
  assets,
  reminders,
  gameAddOns = []
}: {
  today?: Date;
  assets: ReminderSourceAsset[];
  reminders: ReminderRecord[];
  gameAddOns?: GameAddOnExpiryFact[];
}): ReminderCenterItem[] {
  const todayStart = startOfDay(today);
  const systemItems = assets.flatMap((asset): ReminderCenterItem[] => {
    if (asset.isSubscription) {
      const facts = buildSubscriptionReminderFacts(asset, todayStart);
      const items: ReminderCenterItem[] = [];

      if (facts.payment) {
        const paymentDate = startOfDay(facts.payment.date).toISOString();
        const days = daysUntil(facts.payment.date, todayStart);
        if (days !== null && days <= UPCOMING_WINDOW_DAYS) items.push({
          id: `system-renewal-${asset.id}-${paymentDate}`,
          dismissKey: `system-renewal:${asset.id}:${paymentDate}`,
          title: days < 0 ? `${asset.name} 续费已逾期` : `${asset.name} 即将续费`,
          assetName: asset.name,
          typeLabel: "订阅续费",
          date: startOfDay(facts.payment.date),
          statusLabel: statusText(days),
          href: `/assets/${asset.id}`,
          daysRemaining: days,
          urgency: urgencyFromDays(days),
          source: "system"
        });
      }

      // 停止续费不等于权益结束：已有权益的到期日仍要进入提醒中心。
      if (facts.coverage) {
        const coverageDate = startOfDay(facts.coverage.date).toISOString();
        const days = daysUntil(facts.coverage.date, todayStart);
        if (days !== null && days <= UPCOMING_WINDOW_DAYS && days >= -SUBSCRIPTION_COVERAGE_RETENTION_DAYS) items.push({
          id: `system-coverage-${asset.id}-${coverageDate}`,
          dismissKey: `system-coverage:${asset.id}:${coverageDate}`,
          title: days < 0 ? `${asset.name} 权益已到期` : `${asset.name} 权益到期`,
          assetName: asset.name,
          typeLabel: "权益到期",
          date: startOfDay(facts.coverage.date),
          statusLabel: days < 0 ? `已到期 ${Math.abs(days)} 天` : statusText(days),
          href: `/assets/${asset.id}`,
          daysRemaining: days,
          urgency: urgencyFromDays(days),
          source: "system"
        });
      }

      return items;
    }

    if (asset.status !== "ACTIVE" || !asset.warrantyExpireDate) return [];
    const days = daysUntil(asset.warrantyExpireDate, todayStart);
    if (days === null || days > UPCOMING_WINDOW_DAYS) return [];
    return [{
      id: `system-warranty-${asset.id}-${startOfDay(asset.warrantyExpireDate).toISOString()}`,
      dismissKey: `system-warranty:${asset.id}:${startOfDay(asset.warrantyExpireDate).toISOString()}`,
      title: days < 0 ? `${asset.name} 保修已逾期` : `${asset.name} 保修即将到期`,
      assetName: asset.name,
      typeLabel: "保修到期",
      date: startOfDay(asset.warrantyExpireDate),
      statusLabel: statusText(days),
      href: `/assets/${asset.id}`,
      daysRemaining: days,
      urgency: urgencyFromDays(days),
      source: "system"
    }];
  });

  const manualItems = reminders
    .filter((reminder) => reminder.status === "OPEN" && !systemReminderTypes.has(reminder.type))
    .map((reminder): ReminderCenterItem => {
      const days = daysUntil(reminder.date, todayStart) ?? 0;
      return {
        id: `manual-${reminder.id}`,
        recordId: reminder.id,
        title: reminder.title,
        assetName: reminder.asset?.name ?? (reminder.assetId ? "关联资产已删除" : "未关联资产"),
        typeLabel: reminderTypeLabel[reminder.type] ?? reminder.type,
        date: startOfDay(reminder.date),
        statusLabel: statusText(days),
        href: reminder.asset ? `/assets/${reminder.asset.id}` : undefined,
        daysRemaining: days,
        urgency: days < 0 ? "overdue" : days === 0 ? "today" : days <= UPCOMING_WINDOW_DAYS ? "upcoming" : "normal",
        source: "manual"
      };
    });

  const gameItems: ReminderCenterItem[] = gameAddOns.flatMap((item) => {
    const days = signedDaysBetween(todayStart, item.expiresAt);
    if (days == null || days > UPCOMING_WINDOW_DAYS || days < -7) return [];
    return [{ id: `system-game-expiry-${item.id}`, dismissKey: `system-game-expiry:${item.id}:${item.expiresAt.toISOString()}`,
      title: `${item.name}${days < 0 ? " 权益已到期" : " 权益到期"}`, assetName: item.gameTitle, typeLabel: "游戏权益到期",
      date: startOfDay(item.expiresAt), statusLabel: days < 0 ? `已到期 ${Math.abs(days)} 天` : statusText(days),
      href: `/games/${item.gameId}#game-addon-${item.id}`, daysRemaining: days, urgency: urgencyFromDays(days), source: "system" }];
  });

  return [...systemItems, ...manualItems, ...gameItems].sort((a, b) => {
    const priority = (item: ReminderCenterItem) => item.urgency === "overdue" ? 0 : item.urgency === "today" ? 1 : 2;
    const priorityDiff = priority(a) - priority(b);
    if (priorityDiff !== 0) return priorityDiff;
    return a.date.getTime() - b.date.getTime();
  });
}

export function dismissReminderCenterItems(items: ReminderCenterItem[], dismissedKeys: ReadonlySet<string>) {
  return items.filter((item) => item.source !== "system" || item.urgency !== "overdue" || !item.dismissKey || !dismissedKeys.has(item.dismissKey));
}

export function reminderCenterStats(items: ReminderCenterItem[]) {
  return {
    total: items.length,
    overdue: items.filter((item) => item.urgency === "overdue").length,
    today: items.filter((item) => item.urgency === "today").length,
    upcoming: items.filter((item) => item.urgency === "upcoming").length
  };
}
