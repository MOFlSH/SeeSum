import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseTrashQuery, permanentlyDeleteAsset } from "@/lib/trash";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const { where, orderBy } = parseTrashQuery(searchParams);

  const rows = await prisma.asset.findMany({
    where,
    orderBy,
    select: {
      id: true,
      assetCode: true,
      name: true,
      serialNumber: true,
      price: true,
      status: true,
      deletedAt: true,
      coverImage: true,
      isSubscription: true,
      category: true,
      location: { include: { parent: true } },
      _count: { select: { attachments: true } }
    }
  });

  return NextResponse.json(
    rows.map((row) => ({
      id: row.id,
      assetCode: row.assetCode,
      name: row.name,
      serialNumber: row.serialNumber,
      price: row.price,
      status: row.status,
      deletedAt: row.deletedAt?.toISOString() ?? "",
      coverImage: row.coverImage,
      isSubscription: row.isSubscription,
      category: row.category,
      location: row.location,
      attachmentCount: row._count.attachments
    }))
  );
}

export async function DELETE() {
  const ids = await prisma.asset.findMany({
    where: { deletedAt: { not: null } },
    select: { id: true }
  });

  for (const asset of ids) {
    await permanentlyDeleteAsset(asset.id);
  }

  return NextResponse.json({ ok: true, count: ids.length });
}
