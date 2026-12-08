import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { descendantLocationIds } from "@/lib/locations";

type LocationAsset = {
  id: string;
  name: string;
  assetCode: string;
  status: string;
  price: number;
  coverImage: string | null;
  category: { name: string } | null;
  locationId: string | null;
};

const DEFAULT_LOCATION_COLOR = "#6d8c89";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown) {
  const valueText = text(value);
  return valueText ? valueText : null;
}

function assetValue(asset: { status: string; price: number }) {
  return asset.status === "ACTIVE" || asset.status === "RETIRED" ? asset.price : 0;
}

async function getLocationPayload() {
  const [locations, assets, unsetAssets] = await Promise.all([
    prisma.location.findMany({
      where: { isArchived: false },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.asset.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        assetCode: true,
        status: true,
        price: true,
        coverImage: true,
        locationId: true,
        category: { select: { name: true } }
      },
      orderBy: { updatedAt: "desc" }
    }),
    prisma.asset.findMany({
      where: { deletedAt: null, locationId: null },
      select: {
        id: true,
        name: true,
        assetCode: true,
        status: true,
        price: true,
        coverImage: true,
        locationId: true,
        category: { select: { name: true } }
      },
      orderBy: { updatedAt: "desc" }
    })
  ]);

  const locationDtos = locations.map((location) => {
    const ids = descendantLocationIds(locations, location.id);
    const directAssets = assets.filter((asset) => asset.locationId === location.id);
    const totalAssets = assets.filter((asset) => asset.locationId && ids.includes(asset.locationId));
    return {
      ...location,
      directAssetCount: directAssets.length,
      totalAssetCount: totalAssets.length,
      directAssetValue: directAssets.reduce((sum, asset) => sum + assetValue(asset), 0),
      totalAssetValue: totalAssets.reduce((sum, asset) => sum + assetValue(asset), 0),
      childCount: locations.filter((item) => item.parentId === location.id).length,
      assets: directAssets,
      totalAssets
    };
  });

  return {
    locations: locationDtos,
    unsetAssets,
    summary: {
      locationCount: locations.length,
      usedLocationCount: locationDtos.filter((item) => item.totalAssetCount > 0).length,
      unsetAssetCount: unsetAssets.length,
      locatedAssetValue: assets.filter((asset) => asset.locationId).reduce((sum, asset) => sum + assetValue(asset), 0)
    }
  };
}

export async function GET() {
  return NextResponse.json(await getLocationPayload());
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
  const body = await request.json();
  if (body.action === "moveAssets") {
    const assetIds = Array.isArray(body.assetIds) ? body.assetIds.map(String).filter(Boolean) : [];
    if (assetIds.length === 0) return NextResponse.json({ error: "请选择要移动的资产" }, { status: 400 });
    await prisma.asset.updateMany({
      where: { id: { in: assetIds } },
      data: { locationId: optionalText(body.locationId) }
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported location action" }, { status: 400 });
}

export async function DELETE(request: Request) {
  const body = await request.json();
  const id = text(body.id);
  if (!id) return NextResponse.json({ error: "缺少位置 ID" }, { status: 400 });

  const [assetCount, childCount] = await Promise.all([
    prisma.asset.count({ where: { locationId: id, deletedAt: null } }),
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
