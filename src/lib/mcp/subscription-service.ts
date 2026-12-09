/**
 * MCP 订阅只读能力。
 * 订阅写入仍由 SubscriptionService / 订阅页面负责；这里只复用同一套
 * 状态与成本口径，避免 MCP 里出现第二套周期换算。
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { estimateSubscriptionCosts } from "../subscription-cost";
import {
  isRecurringSubscriptionActive,
  nextSubscriptionPayment,
  renewalModeLabels,
  renewalModeOf,
  subscriptionStatusLabel
} from "../subscription-state";
import { McpAssetError } from "./asset-service";
import { listSubscriptionsSchema } from "./schemas";

const subscriptionListSelect = {
  id: true, assetCode: true, name: true, status: true, subStatus: true,
  billingCycle: true, price: true, purchaseDate: true, nextRenewalDate: true,
  serviceExpiresAt: true, autoRenew: true, renewalMode: true, renewalPrice: true,
  coverImage: true, updatedAt: true,
  subscriptionBills: {
    where: { status: "paid" }, orderBy: { periodEnd: "desc" }, take: 5,
    select: { amount: true, status: true, periodStart: true, periodEnd: true }
  }
} satisfies Prisma.AssetSelect;

function round(value: number | null) {
  return value === null ? null : Math.round(value * 100) / 100;
}

export async function listMcpSubscriptions(input: unknown, now = new Date()) {
  const { search, subStatus, offset, limit } = listSubscriptionsSchema.parse(input);
  const where: Prisma.AssetWhereInput = {
    deletedAt: null,
    isSubscription: true,
    ...(subStatus ? { subStatus } : {}),
    ...(search ? { OR: [{ name: { contains: search } }, { description: { contains: search } }] } : {})
  };

  return prisma.$transaction(async (tx) => {
    const [total, rows] = await Promise.all([
      tx.asset.count({ where }),
      tx.asset.findMany({
        where, skip: offset, take: limit,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        select: subscriptionListSelect
      })
    ]);
    return {
      total,
      offset,
      limit,
      subscriptions: rows.map((row) => {
        const costs = estimateSubscriptionCosts(row);
        return {
          id: row.id,
          assetCode: row.assetCode,
          name: row.name,
          status: row.status,
          subStatus: row.subStatus,
          statusLabel: subscriptionStatusLabel(row, now),
          active: isRecurringSubscriptionActive(row, now),
          billingCycle: row.billingCycle,
          price: row.price,
          purchaseDate: row.purchaseDate,
          nextRenewalDate: row.nextRenewalDate,
          serviceExpiresAt: row.serviceExpiresAt,
          renewalMode: renewalModeOf(row),
          renewalPrice: row.renewalPrice,
          monthlyEquivalent: costs.monthly,
          annualEquivalent: costs.annual,
          coverImage: row.coverImage,
          updatedAt: row.updatedAt
        };
      })
    };
  });
}

export async function getMcpSubscription(id: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const subscription = await tx.asset.findFirst({
      where: { id, isSubscription: true, deletedAt: null },
      select: {
        id: true, assetCode: true, name: true, description: true, status: true, subStatus: true,
        price: true, billingCycle: true, purchaseDate: true, nextRenewalDate: true,
        serviceExpiresAt: true, serviceExpirySource: true, autoRenew: true,
        renewalMode: true, renewalPrice: true, purchaseChannel: true,
        subscriptionSource: true, paymentMethod: true, serviceUrl: true, manageUrl: true,
        usageFrequency: true, valueRating: true, worthKeeping: true, notes: true,
        coverImage: true, createdAt: true, updatedAt: true,
        tags: { select: { tag: { select: { id: true, name: true } } } },
        subscriptionBills: { orderBy: { billDate: "desc" }, take: 24 }
      }
    });
    if (!subscription) throw new McpAssetError("订阅不存在或已删除");

    const [paidTotal, upcomingBills] = await Promise.all([
      tx.subscriptionBill.aggregate({ where: { assetId: id, status: "paid" }, _sum: { amount: true } }),
      tx.subscriptionBill.findMany({
        where: { assetId: id, status: "upcoming" },
        orderBy: { billDate: "asc" }, take: 5,
        select: { id: true, billDate: true, amount: true, currency: true, periodStart: true, periodEnd: true }
      })
    ]);

    const costs = estimateSubscriptionCosts(subscription);
    return {
      id: subscription.id,
      assetCode: subscription.assetCode,
      name: subscription.name,
      description: subscription.description,
      status: subscription.status,
      subStatus: subscription.subStatus,
      statusLabel: subscriptionStatusLabel(subscription, now),
      billingCycle: subscription.billingCycle,
      price: subscription.price,
      purchaseDate: subscription.purchaseDate,
      nextRenewalDate: subscription.nextRenewalDate,
      serviceExpiresAt: subscription.serviceExpiresAt,
      serviceExpirySource: subscription.serviceExpirySource,
      autoRenew: subscription.autoRenew,
      renewalMode: renewalModeOf(subscription),
      renewalModeLabel: renewalModeLabels[renewalModeOf(subscription)],
      renewalPrice: subscription.renewalPrice,
      purchaseChannel: subscription.purchaseChannel,
      subscriptionSource: subscription.subscriptionSource,
      paymentMethod: subscription.paymentMethod,
      serviceUrl: subscription.serviceUrl,
      manageUrl: subscription.manageUrl,
      usageFrequency: subscription.usageFrequency,
      valueRating: subscription.valueRating,
      worthKeeping: subscription.worthKeeping,
      notes: subscription.notes,
      coverImage: subscription.coverImage,
      tags: subscription.tags.map((entry) => entry.tag),
      annualEquivalent: costs.annual,
      monthlyEquivalent: costs.monthly,
      paidTotal: round(paidTotal._sum.amount ?? 0),
      nextPayment: nextSubscriptionPayment(subscription, upcomingBills),
      upcomingBills,
      bills: subscription.subscriptionBills.map((bill) => ({
        id: bill.id,
        billDate: bill.billDate,
        amount: bill.amount,
        currency: bill.currency,
        periodStart: bill.periodStart,
        periodEnd: bill.periodEnd,
        status: bill.status,
        paymentMethod: bill.paymentMethod,
        note: bill.note
      })),
      createdAt: subscription.createdAt,
      updatedAt: subscription.updatedAt
    };
  });
}
