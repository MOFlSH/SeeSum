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

export function currency(value?: number | null) {
  return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(value ?? 0);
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
  if (asset.status === "SOLD" && asset.soldDate) return new Date(asset.soldDate);
  if (asset.status === "RETIRED" && asset.retiredDate) return new Date(asset.retiredDate);
  if (asset.status === "LOST" && asset.lostDate) return new Date(asset.lostDate);
  return new Date();
}

export function dailyCost(asset: { price: number; purchaseDate?: Date | string | null; status: string; soldDate?: Date | string | null; soldPrice?: number | null; retiredDate?: Date | string | null; lostDate?: Date | string | null }) {
  const end = assetEndDate(asset);
  const base = asset.status === "SOLD" ? asset.price - (asset.soldPrice ?? 0) : asset.price;
  return base / daysBetween(asset.purchaseDate, end);
}
