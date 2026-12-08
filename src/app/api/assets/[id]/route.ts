import { SubscriptionService } from "@/lib/subscription-service";
import { mapSubscriptionError } from "@/lib/subscription-errors";
import { NextResponse } from "next/server";
import { resolveIncludeInCost, syncAddOnIncludeFlags } from "@/lib/cost-utils";
import { parseDate } from "@/lib/date";
import { targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import { prisma } from "@/lib/prisma";

const assetStatuses = new Set(["ACTIVE", "RETIRED", "SOLD", "LOST"]);

function assetDetailInclude() {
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
  const asset = await prisma.asset.findUnique({ where: { id }, include: assetDetailInclude() });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  return NextResponse.json(asset);
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json();
  const current = await prisma.asset.findFirst({ where: { id, deletedAt: null }, select: { isSubscription: true } });
  if (current?.isSubscription) {
    try {
      return NextResponse.json(await SubscriptionService.update(id, { ...body,
        startDate: body.startDate ?? body.purchaseDate,
        provider: body.provider ?? body.purchaseChannel,
        status: body.subStatus ?? (body.status === "ACTIVE" ? "active" : body.status === "RETIRED" ? "expired" : body.status)
      }));
    } catch (error) {
      const mapped = mapSubscriptionError(error);
      return NextResponse.json(mapped.body, { status: mapped.status });
    }
  }
  const price = Number(body.price ?? 0);
  const targetDailyCost = targetDailyCostFromGoal({
    targetType: body.targetType,
    targetValue: body.targetValue,
    targetUnit: body.targetUnit,
    targetDailyCost: body.targetDailyCost,
    totalCost: price
  });
  const asset = await prisma.$transaction(async (tx) => {
    await tx.assetTag.deleteMany({ where: { assetId: id } });
    await tx.reminder.deleteMany({ where: { assetId: id, type: "SUBSCRIPTION_RENEWAL" } });
    return tx.asset.update({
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
      include: assetDetailInclude()
    });
  });
  return NextResponse.json(asset);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json();
  if (body.action === "targetDailyCost") {
    const value = body.targetDailyCost === null || body.targetDailyCost === "" ? null : Number(body.targetDailyCost);
    if (value !== null && (!Number.isFinite(value) || value <= 0)) {
      return NextResponse.json({ error: "Invalid targetDailyCost" }, { status: 400 });
    }
  }
  if (body.action === "status" && !assetStatuses.has(body.status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const findAsset = () => tx.asset.findUnique({ where: { id } });
      const findActiveAsset = () => tx.asset.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
      const requireActiveAsset = async () => {
        const asset = await findActiveAsset();
        if (!asset) throw new Error("ASSET_NOT_FOUND");
      };
      const updateActiveAsset = async (data: Record<string, unknown>) => {
        const update = await tx.asset.updateMany({ where: { id, deletedAt: null }, data });
        if (update.count === 0) throw new Error("ASSET_NOT_FOUND");
        return findAsset();
      };

      if (body.action === "trash") {
        const update = await tx.asset.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
        const asset = await findAsset();
        if (!asset) throw new Error("ASSET_NOT_FOUND");
        return update.count === 0 ? asset : findAsset();
      }
      if (body.action === "status") {
        return updateActiveAsset({ status: body.status });
      }
      if (body.action === "restore") {
        const update = await tx.asset.updateMany({ where: { id, deletedAt: { not: null } }, data: { deletedAt: null } });
        const asset = await findAsset();
        if (!asset) throw new Error("ASSET_NOT_FOUND");
        return update.count === 0 ? asset : findAsset();
      }
      if (body.action === "targetDailyCost") {
        const value = body.targetDailyCost === null || body.targetDailyCost === "" ? null : Number(body.targetDailyCost);
        return updateActiveAsset(value === null
          ? { targetDailyCost: null, targetType: null, targetValue: null, targetUnit: null }
          : { targetDailyCost: value, targetType: "DAILY_COST", targetValue: value, targetUnit: "DAY" }
        );
      }
      if (body.action === "maintenance") {
        await requireActiveAsset();
        return tx.maintenanceRecord.create({
          data: {
            assetId: id,
            date: parseDate(body.date) ?? new Date(),
            type: body.type,
            cost: Number(body.cost ?? 0),
            includeInCost: resolveIncludeInCost(body),
            provider: body.provider || null,
            description: body.description || null,
            attachment: body.attachment || null
          }
        });
      }
      if (body.action === "addon") {
        await requireActiveAsset();
        const counted = resolveIncludeInCost(body);
        return tx.addOn.create({
          data: {
            assetId: id,
            name: body.name,
            type: body.type || null,
            amount: Number(body.amount ?? 0),
            purchaseDate: parseDate(body.purchaseDate),
            purchaseChannel: body.purchaseChannel || null,
            orderNumber: body.orderNumber || null,
            ...syncAddOnIncludeFlags(counted),
            description: body.description || null,
            attachment: body.attachment || null
          }
        });
      }
      if (body.action === "cover") {
        return updateActiveAsset({ coverImage: body.coverImage });
      }

      throw new Error("UNSUPPORTED_ACTION");
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "ASSET_NOT_FOUND") {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }
    if (error instanceof Error && error.message === "UNSUPPORTED_ACTION") {
      return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
    }
    throw error;
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  await prisma.asset.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
