import { getLocationsOverview, listLocationAssets, matchLocationAssets, moveLocationAssets } from "@/lib/location-service";
import { parsePagination } from "@/lib/pagination";
import { assetWriteResponse, readAssetWriteBody } from "@/lib/asset-route";
import { z } from "zod";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { descendantLocationIds } from "@/lib/locations";

const DEFAULT_LOCATION_COLOR = "#6d8c89";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown) {
  const valueText = text(value);
  return valueText ? valueText : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return assetWriteResponse(async () => {
    if (params.has("search")) return matchLocationAssets(params.get("search")?.trim() ?? "");
    if (params.has("locationId")) return listLocationAssets(params.get("locationId") || "unset", params.get("scope") === "descendants", parsePagination(params) ?? { page: 1, pageSize: 48 });
    return getLocationsOverview();
  });
}

export async function POST(request: Request) {
  const body = await request.json();
  const name = text(body.name);
  if (!name) return NextResponse.json({ error: "位置名称不能为空" }, { status: 400 });

  const item = await prisma.location.create({
    data: {
      name,
      parentId: optionalText(body.parentId),
      description: optionalText(body.description),
      icon: optionalText(body.icon) ?? "Home",
      color: optionalText(body.color) ?? DEFAULT_LOCATION_COLOR,
      sortOrder: Number(body.sortOrder ?? 0)
    }
  });
  return NextResponse.json(item);
}

export async function PUT(request: Request) {
  const body = await request.json();
  const id = text(body.id);
  const name = text(body.name);
  if (!id || !name) return NextResponse.json({ error: "位置名称不能为空" }, { status: 400 });

  const locations = await prisma.location.findMany({ where: { isArchived: false } });
  const nextParentId = optionalText(body.parentId);
  if (nextParentId) {
    const forbiddenIds = descendantLocationIds(locations, id);
    if (forbiddenIds.includes(nextParentId)) {
      return NextResponse.json({ error: "上级位置不能选择当前位置或它的子位置" }, { status: 400 });
    }
  }

  const item = await prisma.location.update({
    where: { id },
    data: {
      name,
      parentId: nextParentId,
      description: optionalText(body.description),
      icon: optionalText(body.icon) ?? "Home",
      color: optionalText(body.color) ?? DEFAULT_LOCATION_COLOR
    }
  });
  return NextResponse.json(item);
}

export async function PATCH(request: Request) {
  return assetWriteResponse(async () => {
    const body = z.discriminatedUnion("action", [
      z.object({ action: z.literal("moveAssets"), assetIds: z.array(z.string().min(1)).min(1), locationId: z.string().nullish() }),
      z.object({ action: z.literal("moveAllAssets"), sourceLocationId: z.string().min(1), locationId: z.string().nullish() }),
    ]).parse(await readAssetWriteBody(request));
    return moveLocationAssets({ ...body, locationId: body.locationId || null });
  });
}

export async function DELETE(request: Request) {
  const body = await request.json();
  const id = text(body.id);
  if (!id) return NextResponse.json({ error: "缺少位置 ID" }, { status: 400 });

  const [assetCount, childCount] = await Promise.all([
    prisma.asset.count({ where: { locationId: id, deletedAt: null, isSubscription: false } }),
    prisma.location.count({ where: { parentId: id, isArchived: false } })
  ]);

  if (childCount > 0) {
    return NextResponse.json({ error: "该位置下还有子位置，请先移动或删除子位置" }, { status: 400 });
  }
  if (assetCount > 0 && body.clearAssets !== true) {
    return NextResponse.json({ error: "该位置下还有资产，请先移动资产或确认清空位置" }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    if (assetCount > 0) await tx.asset.updateMany({ where: { locationId: id }, data: { locationId: null } });
    await tx.location.delete({ where: { id } });
  });

  return NextResponse.json({ ok: true });
}
