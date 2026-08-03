import { PrismaClient, Asset, SubscriptionBill, Tag, AssetTag } from "@prisma/client";
import { z } from "zod";
import { daysBetween, positiveDaysBetween } from "./date";
import { prisma } from "./prisma";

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
  price: number;
  currency: string;
  billingCycle: string;
  startDate?: string | null; // purchaseDate
  nextRenewalDate?: string | null; // nextRenewalDate
  autoRenew: boolean;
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
    subscribedDays: number | null;
    daysUntilRenewal: number | null;
  };
  createdAt: string;
  updatedAt: string;
};

// Input validation schemas
export const updateSubscriptionInputSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  price: z.number().nonnegative().optional(),
  currency: z.string().optional(),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "ONE_TIME", "CUSTOM"]).optional(),
  startDate: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).nullable().optional(),
  nextRenewalDate: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).nullable().optional(),
  autoRenew: z.boolean().optional(),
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
  renewalReminderDate: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).nullable().optional(),
});

export const addBillInputSchema = z.object({
  billDate: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)),
  amount: z.number().nonnegative(),
  currency: z.string().optional().default("CNY"),
  periodStart: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).nullable().optional(),
  periodEnd: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).nullable().optional(),
  status: billStatusSchema.optional().default("paid"),
  paymentMethod: z.string().nullable().optional(),
  note: z.string().nullable().optional()
});

export const updateBillInputSchema = z.object({
  billDate: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).optional(),
  amount: z.number().nonnegative().optional(),
  currency: z.string().optional(),
  periodStart: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).nullable().optional(),
  periodEnd: z.string().datetime({ offset: true }).or(z.string()).or(z.instanceof(Date)).nullable().optional(),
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
  if (!input.isSubscription || input.createInitialBill === false || amount <= 0 || !purchaseDate) {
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

  if (!asset.autoRenew) return null;
  if (!currentRenewal) {
    return addBillingCycle(new Date(bill.billDate), asset.billingCycle ?? "MONTHLY");
  }
  return addBillingCycle(currentRenewal, asset.billingCycle ?? "MONTHLY");
}

function latestPaidServiceBill(bills: SubscriptionBill[]) {
  return [...bills]
    .filter((bill) => bill.status === "paid" && bill.periodStart && bill.periodEnd)
    .sort((a, b) => new Date(b.periodEnd!).getTime() - new Date(a.periodEnd!).getTime())[0] ?? null;
}

/**
 * 统一金额精度格式化，计算年化成本、折算月费、累计支出（排除 refunded 状态的账单）、已订阅天数、距离续费天数
 */
export function calculateMetrics(asset: any, bills: SubscriptionBill[]): SubscriptionDTO["metrics"] {
  const price = asset.price ?? 0;
  const cycle = asset.billingCycle ?? "MONTHLY";
  const customDays = cycle.toUpperCase() === "CUSTOM" ? positiveDaysBetween(asset.purchaseDate, asset.nextRenewalDate) : null;
  const currentBill = latestPaidServiceBill(bills);
  const currentBillDays = currentBill ? positiveDaysBetween(currentBill.periodStart, currentBill.periodEnd) : null;

  // 1. Annualized Cost
  let annualizedCost: number | null = null;
  if (cycle !== "ONE_TIME" && asset.subStatus !== "lifetime") {
    if (currentBill && currentBillDays) {
      annualizedCost = ((currentBill.amount ?? 0) * 365) / currentBillDays;
    } else {
      switch (cycle.toUpperCase()) {
        case "WEEKLY": annualizedCost = price * 52; break;
        case "MONTHLY": annualizedCost = price * 12; break;
        case "QUARTERLY": annualizedCost = price * 4; break;
        case "HALF_YEARLY": annualizedCost = price * 2; break;
        case "YEARLY": annualizedCost = price; break;
        case "CUSTOM": annualizedCost = customDays ? (price * 365) / customDays : null; break;
      }
    }
  }

  // 2. Monthly Equivalent
  let monthlyEquivalent: number | null = null;
  if (cycle !== "ONE_TIME" && asset.subStatus !== "lifetime") {
    if (annualizedCost !== null) {
      monthlyEquivalent = annualizedCost / 12;
    } else {
      switch (cycle.toUpperCase()) {
        case "WEEKLY": monthlyEquivalent = (price * 52) / 12; break;
        case "MONTHLY": monthlyEquivalent = price; break;
        case "QUARTERLY": monthlyEquivalent = price / 3; break;
        case "HALF_YEARLY": monthlyEquivalent = price / 6; break;
        case "YEARLY": monthlyEquivalent = price / 12; break;
        case "CUSTOM": monthlyEquivalent = customDays ? ((price * 365) / customDays) / 12 : null; break;
      }
    }
  }

  // Round to 2 decimals safely
  if (annualizedCost !== null) annualizedCost = Math.round(annualizedCost * 100) / 100;
  if (monthlyEquivalent !== null) monthlyEquivalent = Math.round(monthlyEquivalent * 100) / 100;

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
  } else if (subscribedDays && (cycle === "ONE_TIME" || asset.subStatus === "lifetime")) {
    dailyEquivalent = (totalSpent || price) / subscribedDays;
  }
  if (dailyEquivalent !== null) dailyEquivalent = Math.round(dailyEquivalent * 100) / 100;

  // 5. Days until renewal
  let daysUntilRenewal: number | null = null;
  if (asset.nextRenewalDate && asset.subStatus !== "lifetime" && asset.subStatus !== "expired") {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const next = new Date(asset.nextRenewalDate);
    next.setHours(0, 0, 0, 0);
    daysUntilRenewal = Math.ceil((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  return {
    annualizedCost,
    monthlyEquivalent,
    dailyEquivalent,
    totalSpent: Math.round(totalSpent * 100) / 100,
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

async function refreshRenewalDateFromPaidBillPeriods(tx: any, subscriptionId: string) {
  const sub = await tx.asset.findUnique({
    where: { id: subscriptionId, isSubscription: true, deletedAt: null }
  });
  if (!sub) throw new Error("Subscription not found");

  const latestPaidPeriod = await tx.subscriptionBill.findFirst({
    where: {
      assetId: subscriptionId,
      status: "paid",
      periodEnd: { not: null }
    },
    orderBy: { periodEnd: "desc" }
  });
  if (!latestPaidPeriod?.periodEnd) return;

  const oldRenewal = sub.nextRenewalDate;
  const nextDate = new Date(latestPaidPeriod.periodEnd);
  const priceChanged = sub.price !== latestPaidPeriod.amount;
  if (oldRenewal && oldRenewal.getTime() === nextDate.getTime() && !priceChanged) return;

  await tx.asset.update({
    where: { id: subscriptionId },
    data: { nextRenewalDate: nextDate, price: latestPaidPeriod.amount }
  });
  await syncReminderDate(tx, subscriptionId, oldRenewal, nextDate);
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
    price: asset.price,
    currency: asset.currency ?? "CNY",
    billingCycle: asset.billingCycle ?? "MONTHLY",
    startDate: asset.purchaseDate ? (asset.purchaseDate instanceof Date ? asset.purchaseDate.toISOString() : new Date(asset.purchaseDate).toISOString()) : null,
    nextRenewalDate: asset.nextRenewalDate ? (asset.nextRenewalDate instanceof Date ? asset.nextRenewalDate.toISOString() : new Date(asset.nextRenewalDate).toISOString()) : null,
    autoRenew: asset.autoRenew,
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
  /**
   * 获取 DTO 订阅信息
   */
  async getById(id: string): Promise<SubscriptionDTO | null> {
    const existing = await prisma.asset.findUnique({
      where: { id, isSubscription: true, deletedAt: null },
      select: { id: true }
    });
    if (!existing) return null;

    await prisma.$transaction(async (tx) => {
      await refreshRenewalDateFromPaidBillPeriods(tx, id);
    });

    const asset = await prisma.asset.findUnique({
      where: { id, isSubscription: true, deletedAt: null },
      include: {
        tags: { include: { tag: true } },
        subscriptionBills: { orderBy: { billDate: "desc" } }
      }
    });
    return mapToDTO(asset);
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
    if (parsed.currency !== undefined) updateData.currency = parsed.currency;
    if (parsed.billingCycle !== undefined) updateData.billingCycle = parsed.billingCycle;
    if (parsed.startDate !== undefined) updateData.purchaseDate = parsed.startDate ? new Date(parsed.startDate) : null;
    if (parsed.nextRenewalDate !== undefined) updateData.nextRenewalDate = parsed.nextRenewalDate ? new Date(parsed.nextRenewalDate) : null;
    if (parsed.autoRenew !== undefined) updateData.autoRenew = parsed.autoRenew;
    if (parsed.provider !== undefined) updateData.purchaseChannel = parsed.provider;
    if (parsed.subscriptionSource !== undefined) updateData.subscriptionSource = parsed.subscriptionSource;
    if (parsed.paymentMethod !== undefined) updateData.paymentMethod = parsed.paymentMethod;
    if (parsed.serviceUrl !== undefined) updateData.serviceUrl = parsed.serviceUrl;
    if (parsed.manageUrl !== undefined) updateData.manageUrl = parsed.manageUrl;
    if (parsed.status !== undefined) {
      updateData.subStatus = parsed.status;
      updateData.status = (parsed.status === "cancelled" || parsed.status === "expired") ? "RETIRED" : "ACTIVE";
    }
    if (parsed.usageFrequency !== undefined) updateData.usageFrequency = parsed.usageFrequency;
    if (parsed.valueRating !== undefined) updateData.valueRating = parsed.valueRating;
    if (parsed.worthKeeping !== undefined) updateData.worthKeeping = parsed.worthKeeping;
    if (parsed.notes !== undefined) updateData.notes = parsed.notes;

    const updatedAsset = await prisma.$transaction(async (tx) => {
      const current = await tx.asset.findUnique({
        where: { id, isSubscription: true, deletedAt: null }
      });
      if (!current) throw new Error("Subscription not found");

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

      return updated;
    });

    return mapToDTO(updatedAsset);
  },

  /**
   * 新增账单，并根据自动续费选项推算下次续费日期和更新关联提醒日期
   */
  async addBill(subscriptionId: string, data: any): Promise<SubscriptionDTO> {
    const parsed = addBillInputSchema.parse(data);

    await prisma.$transaction(async (tx) => {
      const sub = await tx.asset.findUnique({
        where: { id: subscriptionId, isSubscription: true, deletedAt: null }
      });
      if (!sub) throw new Error("Subscription not found");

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

      const nextDate = resolveNextRenewalDateAfterBill(sub, bill);
      if (nextDate) {
        const oldRenewal = sub.nextRenewalDate;
        await tx.asset.update({
          where: { id: subscriptionId },
          data: { nextRenewalDate: nextDate, price: bill.amount }
        });
        await syncReminderDate(tx, subscriptionId, oldRenewal, nextDate);
      }
    });

    return (await this.getById(subscriptionId))!;
  },

  /**
   * 修改账单，严格校验 bill.assetId === id
   */
  async updateBill(subscriptionId: string, billId: string, data: any): Promise<SubscriptionDTO> {
    const parsed = updateBillInputSchema.parse(data);

    await prisma.$transaction(async (tx) => {
      const bill = await tx.subscriptionBill.findFirst({
        where: { id: billId, assetId: subscriptionId }
      });
      if (!bill) throw new Error("Bill not found or does not belong to subscription");

      const updateData: any = {};
      if (parsed.billDate !== undefined) updateData.billDate = new Date(parsed.billDate);
      if (parsed.amount !== undefined) updateData.amount = parsed.amount;
      if (parsed.currency !== undefined) updateData.currency = parsed.currency;
      if (parsed.periodStart !== undefined) updateData.periodStart = parsed.periodStart ? new Date(parsed.periodStart) : null;
      if (parsed.periodEnd !== undefined) updateData.periodEnd = parsed.periodEnd ? new Date(parsed.periodEnd) : null;
      if (parsed.status !== undefined) updateData.status = parsed.status;
      if (parsed.paymentMethod !== undefined) updateData.paymentMethod = parsed.paymentMethod;
      if (parsed.note !== undefined) updateData.note = parsed.note;

      await tx.subscriptionBill.update({
        where: { id: billId },
        data: updateData
      });
      await refreshRenewalDateFromPaidBillPeriods(tx, subscriptionId);
    });

    return (await this.getById(subscriptionId))!;
  },

  /**
   * 删除账单，严格校验 bill.assetId === id
   */
  async deleteBill(subscriptionId: string, billId: string): Promise<SubscriptionDTO> {
    await prisma.$transaction(async (tx) => {
      const bill = await tx.subscriptionBill.findFirst({
        where: { id: billId, assetId: subscriptionId }
      });
      if (!bill) throw new Error("Bill not found or does not belong to subscription");

      await tx.subscriptionBill.delete({ where: { id: billId } });
      await refreshRenewalDateFromPaidBillPeriods(tx, subscriptionId);
    });

    return (await this.getById(subscriptionId))!;
  },

  async softDelete(id: string) {
    return prisma.$transaction(async (tx) => {
      const subscription = await tx.asset.findFirst({
        where: { id, isSubscription: true, deletedAt: null },
        select: { id: true }
      });
      if (!subscription) throw new Error("Subscription not found");

      return tx.asset.update({
        where: { id },
        data: { deletedAt: new Date() }
      });
    });
  }
};
