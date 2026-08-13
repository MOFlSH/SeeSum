import { daysBetween as calendarDaysBetween, endDateForStatus, inclusiveDays } from "@/lib/date";
import { netCostAfterSale } from "@/lib/cost-utils";

export const statusLabel: Record<string, string> = {
  ACTIVE: "服役中",
  RETIRED: "已退役",
  SOLD: "已卖出",
  LOST: "丢失"
};

export const reminderTypeLabel: Record<string, string> = {
  SUBSCRIPTION_RENEWAL: "订阅续费",
  WARRANTY_EXPIRY: "保修到期",
  MAINTENANCE: "维护提醒",
  CUSTOM: "自定义提醒"
};

export const billingCycleLabel: Record<string, string> = {
  MONTHLY: "每月",
  QUARTERLY: "每季度",
  HALF_YEARLY: "每半年",
  YEARLY: "每年",
  ONE_TIME: "一次性买断",
  CUSTOM: "自定义周期"
};

export const gameStatusLabel: Record<string, string> = {
  WISHLIST: "想玩",
  BACKLOG: "已拥有未开始",
  PLAYING: "在玩",
  FINISHED: "已通关",
  COMPLETED: "全收集",
  PAUSED: "暂停",
  DROPPED: "弃坑",
  ARCHIVED: "归档",
  SOLD: "已卖出"
};

export const gameMediaFormatLabel: Record<string, string> = {
  Digital: "数字版",
  Cartridge: "卡带",
  Disc: "光盘",
  SubscriptionIncluded: "订阅库",
  Borrowed: "借用",
  Gift: "礼物"
};

export const gameAddOnTypeLabel: Record<string, string> = {
  DLC: "DLC",
  SeasonPass: "季票",
  Expansion: "扩展内容",
  Upgrade: "升级包",
  InGamePurchase: "内购",
  PhysicalBonus: "实体限定",
  Other: "其他"
};

// ===== 游戏库 v2：档案 / 持有版本维度标签 =====
// 旧 gameStatusLabel / gameMediaFormatLabel 在 Task 15 全站迁移完成后移除。

export const gamePlayStatusLabel: Record<string, string> = {
  BACKLOG: "未开始",
  PLAYING: "在玩",
  FINISHED: "已通关",
  COMPLETED: "全收集",
  PAUSED: "暂停",
  DROPPED: "弃坑",
  ARCHIVED: "归档"
};

export const gameOwnershipStatusLabel: Record<string, string> = {
  ACTIVE: "持有中",
  SOLD: "已卖出",
  RETURNED: "已归还",
  ACCESS_ENDED: "已失去访问权"
};

export const gameAcquisitionTypeLabel: Record<string, string> = {
  PURCHASED: "购买",
  FREE_CLAIM: "免费领取",
  GIFT: "赠送",
  SUBSCRIPTION: "订阅获得",
  BORROWED: "借用"
};

export const gameMediaFormatV2Label: Record<string, string> = {
  DIGITAL: "数字版",
  CARTRIDGE: "卡带",
  DISC: "光盘"
};

let serverCookies: (() => any) | undefined;
if (typeof window === "undefined") {
  try {
    const headersModule = "next/headers";
    serverCookies = require(headersModule).cookies;
  } catch (e) {
    // Fallback
  }
}

function getCurrencyFormatPreference(): boolean {
  if (typeof window === "undefined") {
    if (serverCookies) {
      try {
        const cookieStore = serverCookies();
        const val = cookieStore.get("seesum_currency_rounding")?.value;
        return val === "true";
      } catch (e) {
        return false;
      }
    }
    return false;
  } else {
    const match = document.cookie.match(/(?:^|; )seesum_currency_rounding=([^;]*)/);
    return match ? match[1] === "true" : false;
  }
}

export function currency(value?: number | null) {
  const round = getCurrencyFormatPreference();
  if (round) {
    return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(value ?? 0);
  } else {
    return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value ?? 0);
  }
}

export function dateText(value?: string | Date | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

export function daysBetween(start?: string | Date | null, end: Date = new Date()) {
  return Math.max(1, calendarDaysBetween(start, end) ?? 1);
}

export function assetEndDate(asset: { status: string; soldDate?: Date | string | null; retiredDate?: Date | string | null; lostDate?: Date | string | null }) {
  return endDateForStatus(asset);
}

export function dailyCost(asset: { price: number; totalCost?: number; purchaseDate?: Date | string | null; status: string; soldDate?: Date | string | null; soldPrice?: number | null; retiredDate?: Date | string | null; lostDate?: Date | string | null }) {
  const end = assetEndDate(asset);
  const base = netCostAfterSale({
    totalCost: asset.totalCost ?? asset.price,
    status: asset.status,
    soldPrice: asset.soldPrice
  });
  return base / inclusiveDays(asset.purchaseDate, end);
}
