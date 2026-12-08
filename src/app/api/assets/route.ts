import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { resolveIncludeInCost, syncAddOnIncludeFlags } from "@/lib/cost-utils";
import { parseDate } from "@/lib/date";
import { targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import { descendantLocationIds } from "@/lib/locations";
import { prisma } from "@/lib/prisma";
import { mapSubscriptionError } from "@/lib/subscription-errors";
import { SubscriptionService } from "@/lib/subscription-service";

async function nextAssetCode() {
  return `SS-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

function assetListInclude(includeReminders = false) {
  const base = {
    category: true,
    location: { include: { parent: true } },
    tags: { include: { tag: true } }
  };
  return includeReminders ? {
    ...base,
    reminders: { orderBy: { date: "asc" as const } },
    subscriptionBills: {
      where: {
        status: "paid",
        periodStart: { not: null },
        periodEnd: { not: null }
      },
      orderBy: { periodEnd: "desc" as const },
      take: 1,
      select: {
        amount: true,
        status: true,
        periodStart: true,
        periodEnd: true
      }
    }
  } : base;
}

function assetDetailInclude() {
  return {
    ...assetListInclude(),
    reminders: { orderBy: { date: "asc" as const } }
  };
}

/**
 * 列表卡展示日均成本时需要与详情页一致的成本口径。
 * 只取计算所需的两个字段，避免把持续增长的完整记录带进列表。
 */
function assetListCostInclude() {
  return {
    addOns: { select: { amount: true, includeInCost: true } },
    maintenanceRecords: { select: { cost: true, includeInCost: true } }
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const deleted = searchParams.get("deleted") === "true";
  const subscription = searchParams.get("subscription");
  const search = searchParams.get("search") ?? "";
  const status = searchParams.get("status") ?? "";
  const categoryId = searchParams.get("categoryId") ?? "";
  const tagId = searchParams.get("tagId") ?? "";
  const locationId = searchParams.get("locationId") ?? "";
  const includeLocationChildren = searchParams.get("includeLocationChildren") !== "false";
  const billingCycle = searchParams.get("billingCycle") ?? "";
  const autoRenew = searchParams.get("autoRenew") ?? "";
  const locationIds = locationId
    ? includeLocationChildren
      ? descendantLocationIds(await prisma.location.findMany({ where: { isArchived: false } }), locationId)
      : [locationId]
    : [];
  
  const assets = await prisma.asset.findMany({
    where: {
      deletedAt: deleted ? { not: null } : null,
      isSubscription: subscription === null ? undefined : subscription === "true",
      status: status ? (status as never) : undefined,
      categoryId: categoryId || undefined,
      locationId: locationIds.length > 0 ? { in: locationIds } : undefined,
      name: search ? { contains: search } : undefined,
      tags: tagId ? { some: { tagId } } : undefined,
      billingCycle: billingCycle ? (billingCycle as never) : undefined,
      autoRenew: autoRenew === "true" ? true : autoRenew === "false" ? false : undefined
    },
    include: {
      ...assetListInclude(subscription === "true"),
      ...assetListCostInclude()
    },
    orderBy: { updatedAt: "desc" }
  });
  if (subscription === "true") {
    const upcoming = await prisma.subscriptionBill.findMany({ where: { assetId: { in: assets.map(a => a.id) }, status: "upcoming" },
      select: { assetId: true, billDate: true, amount: true, status: true }, orderBy: { billDate: "asc" } });
    const byAsset = new Map<string, typeof upcoming>();
    for (const bill of upcoming) {
      const rows = byAsset.get(bill.assetId) ?? []; rows.push(bill); byAsset.set(bill.assetId, rows);
    }
    return NextResponse.json(assets.map(asset => ({ ...asset, upcomingBills: byAsset.get(asset.id) ?? [] })));
  }
  return NextResponse.json(assets);
}

export async function POST(request: Request) {
  const body = await request.json();
  if (body.isSubscription !== undefined && typeof body.isSubscription !== "boolean") return NextResponse.json({ error: "订阅标记必须是布尔值" }, { status: 400 });
  if (body.isSubscription === true) {
    try { return NextResponse.json(await SubscriptionService.create(body)); }
    catch (error) {
      const mapped = mapSubscriptionError(error);
      return NextResponse.json(mapped.body, { status: mapped.status });
    }
  }
  const price = Number(body.price ?? 0);
  const purchaseDate = parseDate(body.purchaseDate);
  const nextRenewalDate = parseDate(body.nextRenewalDate);
  const targetDailyCost = targetDailyCostFromGoal({
    targetType: body.targetType,
    targetValue: body.targetValue,
    targetUnit: body.targetUnit,
    targetDailyCost: body.targetDailyCost,
    totalCost: price
  });
  const asset = await prisma.asset.create({
    data: {
      assetCode: await nextAssetCode(),
      name: body.name,
      description: body.description || null,
      status: body.isSubscription
        ? ((body.status === "cancelled" || body.status === "expired" || body.status === "RETIRED") ? "RETIRED" : "ACTIVE")
        : (body.status ?? "ACTIVE"),
      price,
      purchaseDate,
      purchaseChannel: body.purchaseChannel || null,
      orderNumber: body.orderNumber || null,
      serialNumber: body.serialNumber || null,
      warrantyExpireDate: parseDate(body.warrantyExpireDate),
      locationId: body.locationId || null,
      categoryId: body.categoryId || null,
      coverImage: body.coverImage || null,
      notes: body.notes || null,
      soldDate: parseDate(body.soldDate),
      soldPrice: body.soldPrice ? Number(body.soldPrice) : null,
      retiredDate: parseDate(body.retiredDate),
      lostDate: parseDate(body.lostDate),
      isSubscription: Boolean(body.isSubscription),
      billingCycle: body.billingCycle || null,
      nextRenewalDate,
      autoRenew: Boolean(body.autoRenew),
      targetType: body.targetType || null,
      targetValue: body.targetValue ? Number(body.targetValue) : null,
      targetUnit: body.targetUnit || null,
      targetDailyCost,
      tags: { create: (body.tagIds ?? []).map((tagId: string) => ({ tagId })) },
      reminders: body.renewalReminderDate ? {
        create: [{
          title: `${body.name} 续费提醒`,
          type: "SUBSCRIPTION_RENEWAL",
          date: parseDate(body.renewalReminderDate) ?? new Date(),
          status: "OPEN"
        }]
      } : undefined,
      maintenanceRecords: { create: (body.maintenanceRecords ?? []).map((item: any) => ({ date: parseDate(item.date) ?? new Date(), type: item.type, cost: Number(item.cost ?? 0), includeInCost: resolveIncludeInCost(item), provider: item.provider || null, description: item.description || null })) },
      addOns: { create: (body.addOns ?? []).map((item: any) => {
        const counted = resolveIncludeInCost(item);
        return { name: item.name, type: item.type || null, amount: Number(item.amount ?? 0), purchaseDate: parseDate(item.purchaseDate), purchaseChannel: item.purchaseChannel || null, orderNumber: item.orderNumber || null, ...syncAddOnIncludeFlags(counted), description: item.description || null };
      }) },
      subStatus: body.status || null, // 对于订阅，前端传的 status 会作为 subStatus
      subscriptionSource: body.subscriptionSource || null,
      paymentMethod: body.paymentMethod || null,
      serviceUrl: body.serviceUrl || null,
      manageUrl: body.manageUrl || null,
      usageFrequency: body.usageFrequency || null,
      valueRating: body.valueRating ? Number(body.valueRating) : null,
      worthKeeping: body.worthKeeping || null
    },
    include: assetDetailInclude()
  });
  return NextResponse.json(asset);
}
