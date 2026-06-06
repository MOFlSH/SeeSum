import { endDateForStatus, inclusiveDays } from "@/lib/date";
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
  if (!start) return 1;
  const from = new Date(start);
  const diff = end.getTime() - from.getTime();
  return Math.max(1, Math.ceil(diff / 86400000));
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
