import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}

export async function PUT(request: Request, context: { params: Promise<{ id: string; addonId: string }> }) {
  const { id, addonId } = await context.params;
  const body = await request.json();
  const counted = body.includeInCost !== false;
  const addOn = await prisma.addOn.update({
    where: { id: addonId, assetId: id },
    data: {
      type: body.type || null,
      name: body.name,
      amount: Number(body.amount ?? 0),
      purchaseDate: parseDate(body.purchaseDate) ?? new Date(),
      purchaseChannel: body.purchaseChannel || null,
      orderNumber: body.orderNumber || null,
      includeInCost: counted,
      included: counted,
      description: body.description || null,
      attachment: body.attachment || null
    }
  });
  return NextResponse.json(addOn);
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string; addonId: string }> }) {
  const { id, addonId } = await context.params;
  await prisma.addOn.delete({ where: { id: addonId, assetId: id } });
  return NextResponse.json({ ok: true });
}
