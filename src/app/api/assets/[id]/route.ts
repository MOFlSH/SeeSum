import { NextResponse } from "next/server";
import { targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import { prisma } from "@/lib/prisma";

function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}

function includeInCost(body: any) {
  if (typeof body.includeInCost === "boolean") return body.includeInCost;
  if (typeof body.included === "boolean") return body.included;
  return Number(body.cost ?? body.amount ?? 0) > 0;
}

function include() {
  return {
    category: true,
    location: { include: { parent: true } },
    tags: { include: { tag: true } },
    maintenanceRecords: { orderBy: { date: "desc" as const } },
    addOns: { orderBy: { createdAt: "desc" as const } },
    attachments: { orderBy: { createdAt: "desc" as const } },
    reminders: { orderBy: { date: "asc" as const } }
  };
}

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const asset = await prisma.asset.findUnique({ where: { id }, include: include() });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  return NextResponse.json(asset);
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json();
  const price = Number(body.price ?? 0);
  const targetDailyCost = targetDailyCostFromGoal({
    targetType: body.targetType,
    targetValue: body.targetValue,
    targetUnit: body.targetUnit,
    targetDailyCost: body.targetDailyCost,
    totalCost: price
  });
  await prisma.assetTag.deleteMany({ where: { assetId: id } });
  await prisma.reminder.deleteMany({ where: { assetId: id, type: "SUBSCRIPTION_RENEWAL" } });
  const asset = await prisma.asset.update({
    where: { id },
    data: {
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
      } : undefined
    },
    include: include()
  });
  return NextResponse.json(asset);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json();
  if (body.action === "trash") {
    return NextResponse.json(await prisma.asset.update({ where: { id }, data: { deletedAt: new Date() } }));
  }
  if (body.action === "status") {
    return NextResponse.json(await prisma.asset.update({ where: { id }, data: { status: body.status } }));
  }
  if (body.action === "restore") {
    return NextResponse.json(await prisma.asset.update({ where: { id }, data: { deletedAt: null } }));
  }
  if (body.action === "targetDailyCost") {
    const value = body.targetDailyCost === null || body.targetDailyCost === "" ? null : Number(body.targetDailyCost);
    if (value !== null && (!Number.isFinite(value) || value <= 0)) {
      return NextResponse.json({ error: "Invalid targetDailyCost" }, { status: 400 });
    }
    return NextResponse.json(await prisma.asset.update({
      where: { id },
      data: value === null
        ? { targetDailyCost: null, targetType: null, targetValue: null, targetUnit: null }
        : { targetDailyCost: value, targetType: "DAILY_COST", targetValue: value, targetUnit: "DAY" }
    }));
  }
  if (body.action === "maintenance") {
    return NextResponse.json(await prisma.maintenanceRecord.create({
      data: {
        assetId: id,
        date: parseDate(body.date) ?? new Date(),
        type: body.type,
        cost: Number(body.cost ?? 0),
        includeInCost: includeInCost(body),
        provider: body.provider || null,
        description: body.description || null,
        attachment: body.attachment || null
      }
    }));
  }
  if (body.action === "addon") {
    const counted = includeInCost(body);
    return NextResponse.json(await prisma.addOn.create({
      data: {
        assetId: id,
        name: body.name,
        type: body.type || null,
        amount: Number(body.amount ?? 0),
        purchaseDate: parseDate(body.purchaseDate),
        purchaseChannel: body.purchaseChannel || null,
        orderNumber: body.orderNumber || null,
        includeInCost: counted,
        description: body.description || null,
        attachment: body.attachment || null,
        included: counted
      }
    }));
  }
  if (body.action === "cover") {
    return NextResponse.json(await prisma.asset.update({ where: { id }, data: { coverImage: body.coverImage } }));
  }
  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  await prisma.asset.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
