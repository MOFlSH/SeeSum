import { NextResponse } from "next/server";
import { targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import { prisma } from "@/lib/prisma";

function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}

function includeInCost(item: any) {
  if (typeof item.includeInCost === "boolean") return item.includeInCost;
  if (typeof item.included === "boolean") return item.included;
  return Number(item.cost ?? item.amount ?? 0) > 0;
}

async function nextAssetCode() {
  const count = await prisma.asset.count();
  return `SS-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;
}

function assetInclude() {
  return {
    category: true,
    location: { include: { parent: true } },
    tags: { include: { tag: true } },
    reminders: { orderBy: { date: "asc" as const } }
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
  const billingCycle = searchParams.get("billingCycle") ?? "";
  const autoRenew = searchParams.get("autoRenew") ?? "";
  
  const assets = await prisma.asset.findMany({
    where: {
      deletedAt: deleted ? { not: null } : null,
      isSubscription: subscription === null ? undefined : subscription === "true",
      status: status ? (status as never) : undefined,
      categoryId: categoryId || undefined,
      name: search ? { contains: search } : undefined,
      tags: tagId ? { some: { tagId } } : undefined,
      billingCycle: billingCycle ? (billingCycle as never) : undefined,
      autoRenew: autoRenew === "true" ? true : autoRenew === "false" ? false : undefined
    },
    include: assetInclude(),
    orderBy: { updatedAt: "desc" }
  });
  return NextResponse.json(assets);
}

export async function POST(request: Request) {
  const body = await request.json();
  const price = Number(body.price ?? 0);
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
      status: body.status ?? "ACTIVE",
      price,
      purchaseDate: parseDate(body.purchaseDate),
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
      nextRenewalDate: parseDate(body.nextRenewalDate),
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
      maintenanceRecords: { create: (body.maintenanceRecords ?? []).map((item: any) => ({ date: parseDate(item.date) ?? new Date(), type: item.type, cost: Number(item.cost ?? 0), includeInCost: includeInCost(item), provider: item.provider || null, description: item.description || null })) },
      addOns: { create: (body.addOns ?? []).map((item: any) => {
        const counted = includeInCost(item);
        return { name: item.name, type: item.type || null, amount: Number(item.amount ?? 0), purchaseDate: parseDate(item.purchaseDate), purchaseChannel: item.purchaseChannel || null, orderNumber: item.orderNumber || null, includeInCost: counted, description: item.description || null, included: counted };
      }) }
    },
    include: assetInclude()
  });
  return NextResponse.json(asset);
}
