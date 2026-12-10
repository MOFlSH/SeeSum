import type { SubscriptionBill } from "@prisma/client";
import { z } from "zod";
import { daysBetween } from "./date";
import {
  assetStatusForSubscriptionStatus,
  renewalModeOf,
  nextSubscriptionPayment,
  hasRenewalPlan,
  type SubscriptionStateInput,
  type RenewalMode
} from "./subscription-state";
import { prisma } from "./prisma";
import { estimateSubscriptionCosts, type SubscriptionCostInput } from "./subscription-cost";
import {
  SubscriptionBillNotFoundError,
  SubscriptionNotFoundError
} from "./subscription-errors";

// Zod schemas for validation
export const subscriptionStatusSchema = z.enum(["trialing", "active", "paused", "cancelled", "expired", "lifetime"]);
export const usageFrequencySchema = z.enum(["daily", "weekly", "monthly", "rarely", "unused"]);
export const worthKeepingSchema = z.enum(["keep", "observe", "cancel"]);
export const subscriptionSourceSchema = z.enum(["app_store", "google_play", "official", "third_party", "bundled", "gift", "other"]);
export const billStatusSchema = z.enum(["upcoming", "paid", "failed", "refunded", "skipped"]);

export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;
export type UsageFrequency = z.infer<typeof usageFrequencySchema>;
export type WorthKeeping = z.infer<typeof worthKeepingSchema>;
export type SubscriptionSource = z.infer<typeof subscriptionSourceSchema>;
export type SubscriptionBillStatus = z.infer<typeof billStatusSchema>;

// DTOs
export type SubscriptionBillDTO = {
  id: string;
  billDate: string;
  amount: number;
  currency: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  status: SubscriptionBillStatus;
  paymentMethod?: string | null;
  note?: string | null;
};

export type SubscriptionDTO = {
  id: string;
  assetCode?: string | null;
  name: string;
  description?: string | null;
  status: SubscriptionStatus;
  /** 资产侧的粗粒度状态，用于与列表共用「服务在用/已停用」判定。 */
  assetStatus: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  /** 数据库中的原始业务状态；旧记录可能为空，标签与菜单据此兜底。 */
  subStatus: string | null;
  price: number;
  currency: string;
  billingCycle: string;
  startDate?: string | null; // purchaseDate
  nextRenewalDate?: string | null; // nextRenewalDate
  autoRenew: boolean;
  renewalMode: RenewalMode;
  renewalPrice: number | null;
  serviceExpiresAt: string | null;
  serviceExpirySource: string | null;
  provider?: string | null; // purchaseChannel
  subscriptionSource?: SubscriptionSource | null;
  paymentMethod?: string | null; // paymentMethod
  serviceUrl?: string | null;
  manageUrl?: string | null;
  usageFrequency?: UsageFrequency | null;
  valueRating?: number | null;
  worthKeeping?: WorthKeeping | null;
  notes?: string | null;
  tags: { id: string; name: string; color: string }[];
  bills: SubscriptionBillDTO[];
  metrics: {
    annualizedCost: number | null;
    monthlyEquivalent: number | null;
    dailyEquivalent: number | null;
    totalSpent: number;
    hasPaidBills: boolean;
    subscribedDays: number | null;
    daysUntilRenewal: number | null;
  };
  createdAt: string;
  updatedAt: string;
};

// Input validation schemas
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const isoDateTimeSchema = z.string().datetime({ offset: true });

function isValidCalendarDate(value: string) {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function isValidDateObject(value: Date) {
  return !Number.isNaN(value.getTime());
}

/**
 * 日期输入只接受 DatePicker 的 YYYY-MM-DD、带时区的 ISO 时间戳或有效 Date。
 * 日期字符串在进入服务层后统一转换为 Date，避免每个调用方各自解析。
 */
export const subscriptionDateInputSchema = z.union([
  z.date().refine(isValidDateObject, { message: "日期无效" }),
  z.string().superRefine((value, ctx) => {
    const validDateOnly = DATE_ONLY_PATTERN.test(value) && isValidCalendarDate(value);
    const validDateTime = isoDateTimeSchema.safeParse(value).success;
    if (!validDateOnly && !validDateTime) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "请输入有效日期" });
    }
  }).transform((value) => new Date(value))
]);

const nullableOptionalDateInputSchema = subscriptionDateInputSchema.nullable().optional();

function dateTime(value: Date | string | null | undefined) {
  if (value === null || value === undefined) return null;
  const result = value instanceof Date ? value : new Date(value);
  return isValidDateObject(result) ? result : null;
}

function dateRangeIssue(path: string) {
  return new z.ZodError([{
    code: z.ZodIssueCode.custom,
    path: [path],
    message: "结束日期必须晚于开始日期"
  }]);
}

/** 校验服务期的闭区间输入，供完整对象和部分更新合并后的值共同使用。 */
export function assertSubscriptionDateRange(
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
  endPath = "periodEnd"
) {
  const startDate = dateTime(start);
  const endDate = dateTime(end);
  if (startDate && endDate && endDate.getTime() <= startDate.getTime()) {
    throw dateRangeIssue(endPath);
  }
}

export const updateSubscriptionInputSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  price: z.number().nonnegative().optional(),
  currency: z.string().optional(),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "ONE_TIME", "CUSTOM"]).optional(),
  startDate: nullableOptionalDateInputSchema,
  nextRenewalDate: nullableOptionalDateInputSchema,
  autoRenew: z.boolean().optional(),
  renewalMode: z.enum(["auto", "manual", "stop"]).optional(),
  renewalPrice: z.number().finite().nonnegative().nullable().optional(),
  serviceExpiresAt: nullableOptionalDateInputSchema,
  categoryId: z.string().nullable().optional(),
  tagIds: z.array(z.string()).optional(),
  provider: z.string().nullable().optional(),
  subscriptionSource: subscriptionSourceSchema.nullable().optional(),
  paymentMethod: z.string().nullable().optional(),
  serviceUrl: z.string().nullable().optional(),
  manageUrl: z.string().nullable().optional(),
  status: subscriptionStatusSchema.optional(),
  usageFrequency: usageFrequencySchema.nullable().optional(),
  valueRating: z.number().int().min(1).max(5).nullable().optional(),
  worthKeeping: worthKeepingSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
  renewalReminderDate: nullableOptionalDateInputSchema,
}).superRefine((input, ctx) => {
  if (input.startDate && input.serviceExpiresAt && input.serviceExpiresAt.getTime() <= input.startDate.getTime()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["serviceExpiresAt"], message: "权益截止日期必须晚于首次启用日期" });
  }
  if (input.startDate && input.nextRenewalDate && input.nextRenewalDate.getTime() <= input.startDate.getTime()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["nextRenewalDate"],
      message: "结束日期必须晚于开始日期"
    });
  }
});

export const addBillInputSchema = z.object({
  billDate: subscriptionDateInputSchema,
  amount: z.number().nonnegative(),
  currency: z.string().optional().default("CNY"),
  periodStart: nullableOptionalDateInputSchema,
  periodEnd: nullableOptionalDateInputSchema,
  status: billStatusSchema.optional().default("paid"),
  paymentMethod: z.string().nullable().optional(),
  note: z.string().nullable().optional()
}).superRefine((input, ctx) => {
  if (input.periodStart && input.periodEnd && input.periodEnd.getTime() <= input.periodStart.getTime()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["periodEnd"],
      message: "结束日期必须晚于开始日期"
    });
  }
});

export const updateBillInputSchema = z.object({
  billDate: subscriptionDateInputSchema.optional(),
  amount: z.number().nonnegative().optional(),
  currency: z.string().optional(),
  periodStart: nullableOptionalDateInputSchema,
  periodEnd: nullableOptionalDateInputSchema,
  status: billStatusSchema.optional(),
  paymentMethod: z.string().nullable().optional(),
  note: z.string().nullable().optional()
});

/**
 * 计费周期平移月份逻辑，提供统一函数防止日期计算漂移
 */
export function addBillingCycle(date: Date, cycle: string): Date | null {
  const d = new Date(date);
  const originalDay = d.getDate();
  switch (cycle.toUpperCase()) {
    case "WEEKLY":
      d.setDate(d.getDate() + 7);
      return d;
    case "MONTHLY":
      d.setMonth(d.getMonth() + 1);
      if (d.getDate() !== originalDay) {
        d.setDate(0);
      }
      return d;
    case "QUARTERLY":
      d.setMonth(d.getMonth() + 3);
      if (d.getDate() !== originalDay) {
        d.setDate(0);
      }
      return d;
    case "HALF_YEARLY":
      d.setMonth(d.getMonth() + 6);
      if (d.getDate() !== originalDay) {
        d.setDate(0);
      }
      return d;
    case "YEARLY":
      d.setFullYear(d.getFullYear() + 1);
      if (d.getDate() !== originalDay) {
        d.setDate(0);
      }
      return d;
    default:
      return null;
  }
}

type InitialSubscriptionBillInput = {
  isSubscription?: boolean | null;
  createInitialBill?: boolean | null;
  price?: number | string | null;
  billingCycle?: string | null;
  purchaseDate?: Date | string | null;
  nextRenewalDate?: Date | string | null;
  paymentMethod?: string | null;
};

export function buildInitialSubscriptionBill(input: InitialSubscriptionBillInput) {
  const amount = Number(input.price ?? 0);
  const purchaseDate = toDate(input.purchaseDate);
  if (!input.isSubscription || input.createInitialBill === false || amount < 0 || (amount === 0 && input.createInitialBill !== true) || !purchaseDate) {
    return null;
  }

  const isBuyout = input.billingCycle === "ONE_TIME";
  const periodEnd = isBuyout
    ? null
    : toDate(input.nextRenewalDate) ?? addBillingCycle(purchaseDate, input.billingCycle ?? "MONTHLY");

  return {
    billDate: purchaseDate,
    amount,
    currency: "CNY",
    periodStart: isBuyout ? null : purchaseDate,
    periodEnd,
    status: "paid",
    paymentMethod: input.paymentMethod || null,
    note: "首笔账单（创建订阅时自动记录）"
  };
}

type RenewalAssetLike = {
  autoRenew?: boolean | null;
  billingCycle?: string | null;
  nextRenewalDate?: Date | string | null;
};

type RenewalBillLike = {
  billDate: Date | string;
  periodEnd?: Date | string | null;
  status?: string | null;
};

function toDate(value?: Date | string | null) {
  return value ? new Date(value) : null;
}

function isPaidBill(status?: string | null) {
  return status === "paid";
}

export function resolveNextRenewalDateAfterBill(asset: RenewalAssetLike, bill: RenewalBillLike): Date | null {
  if (!isPaidBill(bill.status)) return null;

  const currentRenewal = toDate(asset.nextRenewalDate);
  const periodEnd = toDate(bill.periodEnd);
  if (periodEnd) {
    if (!currentRenewal || periodEnd.getTime() > currentRenewal.getTime()) {
      return periodEnd;
    }
    return null;
  }

  // 没有明确服务期时，付款日期不能代表权益截止日期。尤其是补录历史账单，
  // 不应按当前续费日或账单日期猜测并推进新的续费周期。
  return null;
}

/**
 * 统一金额精度格式化，计算年化成本、折算月费、累计支出（排除 refunded 状态的账单）、已订阅天数、距离续费天数
 */
export function calculateMetrics(asset: SubscriptionCostInput & SubscriptionStateInput, bills: SubscriptionBill[]): SubscriptionDTO["metrics"] {
  const price = asset.price ?? 0;
  const cycle = asset.billingCycle ?? "MONTHLY";
  const cycleKey = cycle.toUpperCase();
  const estimatedCosts = estimateSubscriptionCosts({
    price,
    billingCycle: cycleKey,
    subStatus: asset.subStatus,
    purchaseDate: asset.purchaseDate,
    nextRenewalDate: asset.nextRenewalDate,
    serviceExpiresAt: asset.serviceExpiresAt,
    subscriptionBills: bills
  });
  const annualizedCost = estimatedCosts.annual;
  const monthlyEquivalent = estimatedCosts.monthly;

  // 3. Total Spent (Excluding refunded bills)
  const totalSpent = bills
    .filter(b => b.status === "paid")
    .reduce((sum, b) => sum + (b.amount ?? 0), 0);

  // 4. Subscribed Days
  let subscribedDays: number | null = null;
  if (asset.purchaseDate) {
    subscribedDays = daysBetween(asset.purchaseDate);
  }

  // 日化成本：周期订阅按年化成本折算；买断/永久权益按累计投入与已使用天数折算。
  let dailyEquivalent: number | null = null;
  if (annualizedCost !== null) {
    dailyEquivalent = annualizedCost / 365;
  } else if (subscribedDays && (cycleKey === "ONE_TIME" || asset.subStatus?.toLowerCase() === "lifetime")) {
    dailyEquivalent = (bills.some(b => b.status === "paid") ? totalSpent : price) / subscribedDays;
  }
  if (dailyEquivalent !== null) dailyEquivalent = Math.round(dailyEquivalent * 100) / 100;

  // 5. Days until renewal
  let daysUntilRenewal: number | null = null;
  const payment = nextSubscriptionPayment(asset, bills);
  if (payment.date && hasRenewalPlan(asset)) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const next = new Date(payment.date);
    next.setHours(0, 0, 0, 0);
    daysUntilRenewal = Math.ceil((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  return {
    annualizedCost,
    monthlyEquivalent,
    dailyEquivalent,
    totalSpent: Math.round(totalSpent * 100) / 100,
    hasPaidBills: bills.some(b => b.status === "paid"),
    subscribedDays,
    daysUntilRenewal
  };
}

/**
 * 辅助函数：同步检查并更新关联的 Reminder（类型为 SUBSCRIPTION_RENEWAL）的执行日期
 */
async function syncReminderDate(tx: any, assetId: string, oldNextRenewalDate: Date | null, newNextRenewalDate: Date | null) {
  if (!newNextRenewalDate) return;
  const existingReminder = await tx.reminder.findFirst({
    where: { assetId, type: "SUBSCRIPTION_RENEWAL" }
  });
  if (existingReminder) {
    let diffDays = 3;
    if (oldNextRenewalDate) {
      const diffTime = new Date(oldNextRenewalDate).getTime() - new Date(existingReminder.date).getTime();
      diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
      // Guard against abnormal diff values
      if (isNaN(diffDays) || diffDays < 0) {
        diffDays = 3;
      }
    }
    const newReminderDate = new Date(newNextRenewalDate);
    newReminderDate.setDate(newReminderDate.getDate() - diffDays);

    await tx.reminder.update({
      where: { id: existingReminder.id },
      data: {
        date: newReminderDate,
        status: "OPEN" // Reset status to OPEN for the new cycle
      }
    });
  }
}

/** Only bill writes reconcile derived fields; reads never change the database. */
async function reconcileSubscriptionPeriods(tx: any, subscriptionId: string) {
  const sub = await tx.asset.findUnique({ where: { id: subscriptionId, isSubscription: true, deletedAt: null } });
  if (!sub) throw new SubscriptionNotFoundError();
  const bills = await tx.subscriptionBill.findMany({
    where: { assetId: subscriptionId, status: "paid", periodStart: { not: null }, periodEnd: { not: null } },
    orderBy: { periodEnd: "desc" }, select: { id: true, periodStart: true, periodEnd: true }
  });
  const latest = bills.find((bill: any) => bill.periodEnd.getTime() > bill.periodStart.getTime());
  const manual = sub.serviceExpirySource === "manual" ? sub.serviceExpiresAt : sub.serviceExpiryManualDate;
  const useBill = latest && (!manual || latest.periodEnd.getTime() > manual.getTime());
  const expiry = useBill ? latest.periodEnd : manual ?? null;
  const data: any = {
    serviceExpiresAt: expiry,
    serviceExpirySource: useBill ? "bill" : "manual",
    serviceExpiryBillId: useBill ? latest.id : null,
    serviceExpiryManualDate: manual ?? null
  };
  // A manually entered payment date is independent of service coverage.
  if (sub.renewalDateSource === "bill" || (useBill && !sub.nextRenewalDate && sub.renewalDateSource !== "manual")) {
    data.nextRenewalDate = expiry;
    data.renewalDateSource = !useBill && manual ? "manual" : "bill";
    await syncReminderDate(tx, subscriptionId, sub.nextRenewalDate, expiry);
    if (!expiry) await tx.reminder.deleteMany({ where: { assetId: subscriptionId, type: "SUBSCRIPTION_RENEWAL" } });
  }
  await tx.asset.update({ where: { id: subscriptionId }, data });
}

/**
 * 映射数据库 Asset 实体为 SubscriptionDTO
 */
export function mapToDTO(asset: any): SubscriptionDTO {
  const bills = (asset.subscriptionBills ?? []).map((b: any) => ({
    id: b.id,
    billDate: b.billDate instanceof Date ? b.billDate.toISOString() : new Date(b.billDate).toISOString(),
    amount: b.amount,
    currency: b.currency,
    periodStart: b.periodStart ? (b.periodStart instanceof Date ? b.periodStart.toISOString() : new Date(b.periodStart).toISOString()) : null,
    periodEnd: b.periodEnd ? (b.periodEnd instanceof Date ? b.periodEnd.toISOString() : new Date(b.periodEnd).toISOString()) : null,
    status: b.status as SubscriptionBillStatus,
    paymentMethod: b.paymentMethod,
    note: b.note
  }));

  const statusVal = subscriptionStatusSchema.safeParse(asset.subStatus).success
    ? (asset.subStatus as SubscriptionStatus)
    : (asset.status === "ACTIVE" ? "active" : "expired");

  const freqVal = usageFrequencySchema.safeParse(asset.usageFrequency).success
    ? (asset.usageFrequency as UsageFrequency)
    : null;

  const worthVal = worthKeepingSchema.safeParse(asset.worthKeeping).success
    ? (asset.worthKeeping as WorthKeeping)
    : null;

  return {
    id: asset.id,
    assetCode: asset.assetCode,
    name: asset.name,
    description: asset.description,
    status: statusVal,
    assetStatus: asset.status,
    subStatus: asset.subStatus ?? null,
    price: asset.price,
    currency: asset.currency ?? "CNY",
    billingCycle: asset.billingCycle ?? "MONTHLY",
    startDate: asset.purchaseDate ? (asset.purchaseDate instanceof Date ? asset.purchaseDate.toISOString() : new Date(asset.purchaseDate).toISOString()) : null,
    nextRenewalDate: asset.nextRenewalDate ? (asset.nextRenewalDate instanceof Date ? asset.nextRenewalDate.toISOString() : new Date(asset.nextRenewalDate).toISOString()) : null,
    autoRenew: renewalModeOf(asset) === "auto",
    renewalMode: renewalModeOf(asset),
    renewalPrice: asset.renewalPrice ?? null,
    serviceExpiresAt: asset.serviceExpiresAt ? new Date(asset.serviceExpiresAt).toISOString() : null,
    serviceExpirySource: asset.serviceExpirySource ?? null,
    provider: asset.purchaseChannel,
    subscriptionSource: subscriptionSourceSchema.safeParse(asset.subscriptionSource).success
      ? (asset.subscriptionSource as SubscriptionSource)
      : null,
    paymentMethod: asset.paymentMethod,
    serviceUrl: asset.serviceUrl,
    manageUrl: asset.manageUrl,
    usageFrequency: freqVal,
    valueRating: asset.valueRating,
    worthKeeping: worthVal,
    notes: asset.notes,
    tags: (asset.tags ?? []).map((t: any) => ({
      id: t.tag.id,
      name: t.tag.name,
      color: t.tag.color
    })),
    bills,
    metrics: calculateMetrics(asset, asset.subscriptionBills ?? []),
    createdAt: asset.createdAt instanceof Date ? asset.createdAt.toISOString() : new Date(asset.createdAt).toISOString(),
    updatedAt: asset.updatedAt instanceof Date ? asset.updatedAt.toISOString() : new Date(asset.updatedAt).toISOString()
  };
}

export const SubscriptionService = {
  async create(data: any) {
    const parsed = updateSubscriptionInputSchema.parse({ ...data,
      name: z.string().trim().min(1).parse(data.name),
      price: data.price ?? 0, startDate: data.startDate ?? data.purchaseDate ?? null,
      status: data.status ?? "active"
    });
    const billDate = data.createInitialBill === true ? subscriptionDateInputSchema.parse(data.firstBillDate) : null;
    const mode = parsed.renewalMode ?? (parsed.status === "cancelled" ? "stop" : parsed.autoRenew ? "auto" : "manual");
    const initialBill = billDate ? {
      billDate, amount: parsed.price ?? 0, currency: "CNY", status: "paid",
      periodStart: parsed.billingCycle === "ONE_TIME" ? null : parsed.startDate,
      periodEnd: parsed.billingCycle === "ONE_TIME" ? null : parsed.serviceExpiresAt,
      paymentMethod: parsed.paymentMethod, note: "创建订阅时确认的付款记录"
    } : null;
    return prisma.$transaction(async tx => {
      const asset = await tx.asset.create({ data: {
        assetCode: `SS-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        name: parsed.name!, description: parsed.description, price: parsed.price ?? 0,
        purchaseDate: parsed.startDate, isSubscription: true,
        billingCycle: parsed.billingCycle ?? "MONTHLY",
        subStatus: parsed.status ?? "active",
        // 资产状态由订阅业务状态推导，两处写入共用同一映射，避免暂停后仍显示为在用。
        status: assetStatusForSubscriptionStatus(parsed.status ?? "active"),
        nextRenewalDate: parsed.nextRenewalDate, renewalDateSource: parsed.nextRenewalDate ? "manual" : null,
        renewalMode: mode, autoRenew: mode === "auto", renewalPrice: parsed.renewalPrice,
        serviceExpiresAt: parsed.serviceExpiresAt, serviceExpiryManualDate: parsed.serviceExpiresAt,
        serviceExpirySource: "manual", categoryId: parsed.categoryId,
        purchaseChannel: parsed.provider ?? data.purchaseChannel, subscriptionSource: parsed.subscriptionSource,
        // 付款方式会作为列表筛选取值，写入时去掉首尾空白，避免产生看起来相同却匹配不到的分类。
        paymentMethod: parsed.paymentMethod?.trim() || null, serviceUrl: parsed.serviceUrl, manageUrl: parsed.manageUrl,
        usageFrequency: parsed.usageFrequency, valueRating: parsed.valueRating, worthKeeping: parsed.worthKeeping,
        notes: parsed.notes,
        tags: { create: (parsed.tagIds ?? []).map(tagId => ({ tagId })) },
        subscriptionBills: initialBill ? { create: initialBill } : undefined,
        reminders: parsed.renewalReminderDate && mode !== "stop" && !["paused", "expired", "cancelled", "lifetime"].includes(parsed.status ?? "active") ? {
          create: { title: `${parsed.name} 续费提醒`, type: "SUBSCRIPTION_RENEWAL", date: parsed.renewalReminderDate }
        } : undefined
      } });
      if (initialBill) await reconcileSubscriptionPeriods(tx, asset.id);
      return tx.asset.findUniqueOrThrow({ where: { id: asset.id }, include: {
        tags: { include: { tag: true } }, subscriptionBills: { orderBy: { billDate: "desc" } }, reminders: true
      } });
    });
  },
  /**
   * 获取 DTO 订阅信息
   */
  async getById(id: string): Promise<SubscriptionDTO | null> {
    const asset = await prisma.asset.findUnique({
      where: { id, isSubscription: true, deletedAt: null },
      include: {
        tags: { include: { tag: true } },
        subscriptionBills: { orderBy: { billDate: "desc" } }
      }
    });
    return asset ? mapToDTO(asset) : null;
  },

  /**
   * 带有 Zod 校验地更新 Asset 对应订阅字段
   */
  async update(id: string, data: any): Promise<SubscriptionDTO> {
    const parsed = updateSubscriptionInputSchema.parse(data);

    const updateData: any = {};
    if (parsed.name !== undefined) updateData.name = parsed.name;
    if (parsed.description !== undefined) updateData.description = parsed.description;
    if (parsed.price !== undefined) updateData.price = parsed.price;

    if (parsed.billingCycle !== undefined) updateData.billingCycle = parsed.billingCycle;
    if (parsed.startDate !== undefined) updateData.purchaseDate = parsed.startDate ? new Date(parsed.startDate) : null;
    if (parsed.nextRenewalDate !== undefined) {
      updateData.nextRenewalDate = parsed.nextRenewalDate;
      updateData.renewalDateSource = "manual";
    }
    if (parsed.serviceExpiresAt !== undefined) {
      updateData.serviceExpiresAt = parsed.serviceExpiresAt;
      updateData.serviceExpiryManualDate = parsed.serviceExpiresAt;
      updateData.serviceExpirySource = "manual";
      updateData.serviceExpiryBillId = null;
    }
    if (parsed.renewalPrice !== undefined) updateData.renewalPrice = parsed.renewalPrice;
    if (parsed.renewalMode !== undefined) {
      updateData.renewalMode = parsed.renewalMode;
      updateData.autoRenew = parsed.renewalMode === "auto";
    }
    if (parsed.categoryId !== undefined) updateData.categoryId = parsed.categoryId;
    if (parsed.tagIds !== undefined) updateData.tags = { deleteMany: {}, create: parsed.tagIds.map(tagId => ({ tagId })) };
    if (parsed.autoRenew !== undefined && parsed.renewalMode === undefined) {
      updateData.autoRenew = parsed.autoRenew;
      updateData.renewalMode = parsed.autoRenew ? "auto" : "manual";
    }
    if (parsed.provider !== undefined) updateData.purchaseChannel = parsed.provider;
    if (parsed.subscriptionSource !== undefined) updateData.subscriptionSource = parsed.subscriptionSource;
    // 付款方式会作为列表筛选取值，写入时去掉首尾空白，避免产生看起来相同却匹配不到的分类。
    if (parsed.paymentMethod !== undefined) updateData.paymentMethod = parsed.paymentMethod?.trim() || null;
    if (parsed.serviceUrl !== undefined) updateData.serviceUrl = parsed.serviceUrl;
    if (parsed.manageUrl !== undefined) updateData.manageUrl = parsed.manageUrl;
    if (parsed.status !== undefined) {
      // 服务状态变更只同步业务状态与资产状态：不生成账单、不延长权益、不改续费安排与自动续费。
      updateData.subStatus = parsed.status;
      updateData.status = assetStatusForSubscriptionStatus(parsed.status);
    }
    if (parsed.usageFrequency !== undefined) updateData.usageFrequency = parsed.usageFrequency;
    if (parsed.valueRating !== undefined) updateData.valueRating = parsed.valueRating;
    if (parsed.worthKeeping !== undefined) updateData.worthKeeping = parsed.worthKeeping;
    if (parsed.notes !== undefined) updateData.notes = parsed.notes;

    const updatedAsset = await prisma.$transaction(async (tx) => {
      const current = await tx.asset.findUnique({
        where: { id, isSubscription: true, deletedAt: null }
      });
      if (!current) throw new SubscriptionNotFoundError();
      const sameDate = (a: Date | null | undefined, b: Date | null | undefined) => (a?.getTime() ?? null) === (b?.getTime() ?? null);
      if (parsed.nextRenewalDate !== undefined && sameDate(parsed.nextRenewalDate, current.nextRenewalDate)) delete updateData.renewalDateSource;
      if (parsed.serviceExpiresAt !== undefined && sameDate(parsed.serviceExpiresAt, current.serviceExpiresAt)) {
        delete updateData.serviceExpiresAt; delete updateData.serviceExpirySource;
        delete updateData.serviceExpiryBillId; delete updateData.serviceExpiryManualDate;
      }

      const mergedStartDate = parsed.startDate !== undefined ? parsed.startDate : current.purchaseDate;
      const mergedNextRenewalDate = parsed.nextRenewalDate !== undefined
        ? parsed.nextRenewalDate
        : current.nextRenewalDate;
      assertSubscriptionDateRange(mergedStartDate, mergedNextRenewalDate, "nextRenewalDate");
      assertSubscriptionDateRange(mergedStartDate, parsed.serviceExpiresAt !== undefined ? parsed.serviceExpiresAt : current.serviceExpiresAt, "serviceExpiresAt");

      const updated = await tx.asset.update({
        where: { id },
        data: updateData,
        include: {
          tags: { include: { tag: true } },
          subscriptionBills: { orderBy: { billDate: "desc" } }
        }
      });

      if (parsed.renewalReminderDate !== undefined) {
        await tx.reminder.deleteMany({
          where: { assetId: id, type: "SUBSCRIPTION_RENEWAL" }
        });
        if (parsed.renewalReminderDate) {
          await tx.reminder.create({
            data: {
              title: `${updated.name} 续费提醒`,
              type: "SUBSCRIPTION_RENEWAL",
              date: new Date(parsed.renewalReminderDate),
              status: "OPEN",
              assetId: id
            }
          });
        }
      } else if (parsed.nextRenewalDate !== undefined) {
        const oldRenewal = current.nextRenewalDate;
        const newRenewal = parsed.nextRenewalDate ? new Date(parsed.nextRenewalDate) : null;
        await syncReminderDate(tx, id, oldRenewal, newRenewal);
      }

      if (parsed.serviceExpiresAt !== undefined) await reconcileSubscriptionPeriods(tx, id);
      if (parsed.renewalMode === "stop" || parsed.status === "cancelled" || parsed.status === "expired" || parsed.status === "paused") {
        await tx.reminder.deleteMany({ where: { assetId: id, type: "SUBSCRIPTION_RENEWAL" } });
      }
      return tx.asset.findUniqueOrThrow({ where: { id }, include: {
        tags: { include: { tag: true } }, subscriptionBills: { orderBy: { billDate: "desc" } }
      } });
    });

    return mapToDTO(updatedAsset);
  },

  /**
   * 新增账单；只有明确且更晚的服务期结束日才会更新下次续费日期和关联提醒
   */
  async addBill(subscriptionId: string, data: any): Promise<SubscriptionDTO> {
    const parsed = addBillInputSchema.parse(data);

    await prisma.$transaction(async (tx) => {
      const sub = await tx.asset.findUnique({
        where: { id: subscriptionId, isSubscription: true, deletedAt: null }
      });
      if (!sub) throw new SubscriptionNotFoundError();

      const bill = await tx.subscriptionBill.create({
        data: {
          assetId: subscriptionId,
          billDate: new Date(parsed.billDate),
          amount: parsed.amount,
          currency: parsed.currency,
          periodStart: parsed.periodStart ? new Date(parsed.periodStart) : null,
          periodEnd: parsed.periodEnd ? new Date(parsed.periodEnd) : null,
          status: parsed.status,
          paymentMethod: parsed.paymentMethod,
          note: parsed.note
        }
      });

      await reconcileSubscriptionPeriods(tx, subscriptionId);
    });

    return (await this.getById(subscriptionId))!;
  },

  /**
   * 修改账单，严格校验 bill.assetId === id
   */
  async updateBill(subscriptionId: string, billId: string, data: any): Promise<SubscriptionDTO> {
    const parsed = updateBillInputSchema.parse(data);

    await prisma.$transaction(async (tx) => {
      const subscription = await tx.asset.findFirst({ where: { id: subscriptionId, isSubscription: true, deletedAt: null }, select: { id: true } });
      if (!subscription) throw new SubscriptionNotFoundError();
      const bill = await tx.subscriptionBill.findFirst({
        where: { id: billId, assetId: subscriptionId }
      });
      if (!bill) throw new SubscriptionBillNotFoundError();

      const mergedPeriodStart = parsed.periodStart !== undefined ? parsed.periodStart : bill.periodStart;
      const mergedPeriodEnd = parsed.periodEnd !== undefined ? parsed.periodEnd : bill.periodEnd;
      assertSubscriptionDateRange(mergedPeriodStart, mergedPeriodEnd, "periodEnd");

      const updateData: any = {};
      if (parsed.billDate !== undefined) updateData.billDate = new Date(parsed.billDate);
      if (parsed.amount !== undefined) updateData.amount = parsed.amount;

      if (parsed.periodStart !== undefined) updateData.periodStart = parsed.periodStart ? new Date(parsed.periodStart) : null;
      if (parsed.periodEnd !== undefined) updateData.periodEnd = parsed.periodEnd ? new Date(parsed.periodEnd) : null;
      if (parsed.status !== undefined) updateData.status = parsed.status;
      if (parsed.paymentMethod !== undefined) updateData.paymentMethod = parsed.paymentMethod;
      if (parsed.note !== undefined) updateData.note = parsed.note;

      await tx.subscriptionBill.update({
        where: { id: billId },
        data: updateData
      });
      await reconcileSubscriptionPeriods(tx, subscriptionId);
    });

    return (await this.getById(subscriptionId))!;
  },

  /**
   * 删除账单，严格校验 bill.assetId === id
   */
  async deleteBill(subscriptionId: string, billId: string): Promise<SubscriptionDTO> {
    await prisma.$transaction(async (tx) => {
      const subscription = await tx.asset.findFirst({ where: { id: subscriptionId, isSubscription: true, deletedAt: null }, select: { id: true } });
      if (!subscription) throw new SubscriptionNotFoundError();
      const bill = await tx.subscriptionBill.findFirst({
        where: { id: billId, assetId: subscriptionId }
      });
      if (!bill) throw new SubscriptionBillNotFoundError();

      await tx.subscriptionBill.delete({ where: { id: billId } });
      await reconcileSubscriptionPeriods(tx, subscriptionId);
    });

    return (await this.getById(subscriptionId))!;
  },

  async softDelete(id: string) {
    return prisma.$transaction(async (tx) => {
      const subscription = await tx.asset.findFirst({
        where: { id, isSubscription: true, deletedAt: null },
        select: { id: true }
      });
      if (!subscription) throw new SubscriptionNotFoundError();

      return tx.asset.update({
        where: { id },
        data: { deletedAt: new Date() }
      });
    });
  }
};
