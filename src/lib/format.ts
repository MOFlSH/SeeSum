import { daysBetween as calendarDaysBetween, endDateForStatus, inclusiveDays, signedDaysBetween } from "@/lib/date";
import { assetCostBreakdown } from "@/lib/cost-utils";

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

export const subscriptionSourceLabel: Record<string, string> = {
  official: "官网自购",
  app_store: "Apple App Store",
  google_play: "Google Play",
  third_party: "第三方平台",
  bundled: "随设备 / 套餐权益",
  gift: "赠送 / 兑换",
  other: "其他来源"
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

export const gameWishPriorityLabel: Record<string, string> = {
  HIGH: "高",
  MEDIUM: "中",
  LOW: "低"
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

type DailyCostAsset = {
  price: number;
  purchaseDate?: Date | string | null;
  status: string;
  soldDate?: Date | string | null;
  soldPrice?: number | null;
  retiredDate?: Date | string | null;
  lostDate?: Date | string | null;
  costTotals?: import("./cost-utils").AssetCostTotals;
  addOns?: { amount: number; includeInCost: boolean }[];
  maintenanceRecords?: { cost: number; includeInCost: boolean }[];
};

/**
 * 卡片、列表、详情与时间线共用的持有天数（含首尾两天）。
 * 缺少购买日期或结束日期时返回 null，调用方显示“待补充”而不是按 1 天计算。
 */
export function assetHeldDays(asset: Pick<DailyCostAsset, "purchaseDate" | "status" | "soldDate" | "retiredDate" | "lostDate">) {
  if (!asset.purchaseDate) return null;
  const end = assetEndDate(asset);
  if (!end) return null;
  // 历史脏数据（结束日期早于购买日期）不参与日均计算，等待用户修正。
  if ((signedDaysBetween(asset.purchaseDate, end) ?? 0) < 0) return null;
  return inclusiveDays(asset.purchaseDate, end);
}

/**
 * 列表、时间线与详情页共用同一套成本口径：
 * 总投入（购买价 + 计入成本的附加项 + 维护）扣除卖出回收后，按已持有天数摊薄。
 * 无法确定持有期时返回 null，避免把未知日期当成“持有 1 天”放大日均成本。
 */
export function dailyCost(asset: DailyCostAsset): number | null {
  const heldDays = assetHeldDays(asset);
  if (heldDays === null) return null;
  const breakdown = assetCostBreakdown({
    price: asset.price,
    costTotals: asset.costTotals,
    status: asset.status,
    soldPrice: asset.soldPrice,
    addOns: asset.addOns,
    maintenanceRecords: asset.maintenanceRecords
  });
  // 保留真实成本口径：卖出盈利时日均成本为负值，用于表达实际回收超过投入。
  return breakdown.realCost / heldDays;
}
