import { assetSortOptions, type AssetSortKey } from "@/lib/asset-sort";
import { listAssetPage } from "@/lib/asset-list-service";
import { parsePagination } from "@/lib/pagination";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { descendantLocationIds } from "@/lib/locations";
import { prisma } from "@/lib/prisma";
import { AssetService, parseAssetBody } from "@/lib/asset-service";
import { assetWriteErrorResponse, readAssetWriteBody } from "@/lib/asset-route";
import { SubscriptionService } from "@/lib/subscription-service";
import { mapSubscriptionError } from "@/lib/subscription-errors";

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
  
  const where: Prisma.AssetWhereInput = {
    deletedAt: deleted ? { not: null } : null,
    isSubscription: subscription === null ? undefined : subscription === "true",
    status: status ? (status as never) : undefined,
    categoryId: categoryId || undefined,
    locationId: locationIds.length > 0 ? { in: locationIds } : undefined,
    name: search ? { contains: search } : undefined,
    tags: tagId ? { some: { tagId } } : undefined,
    billingCycle: billingCycle ? (billingCycle as never) : undefined,
    autoRenew: autoRenew === "true" ? true : autoRenew === "false" ? false : undefined
  };
  const pagination = parsePagination(searchParams);
  if (pagination && subscription === "false") {
    const requestedSort = searchParams.get("sort");
    const sort = assetSortOptions.some(option => option.value === requestedSort) ? requestedSort as AssetSortKey : "purchase-desc";
    return NextResponse.json(await listAssetPage(where, sort, pagination));
  }
  const assets = await prisma.asset.findMany({
    where,
    include: { ...assetListInclude(subscription === "true"), ...assetListCostInclude() },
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
  try {
    const body = parseAssetBody(await readAssetWriteBody(request));
    if (body.isSubscription === true) {
      try { return NextResponse.json(await SubscriptionService.create(body)); }
      catch (error) {
        const mapped = mapSubscriptionError(error);
        return NextResponse.json(mapped.body, { status: mapped.status });
      }
    }
    return NextResponse.json(await AssetService.create(body));
  } catch (error) { return assetWriteErrorResponse(error); }
}
