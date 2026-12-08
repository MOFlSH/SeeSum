import { NextResponse } from "next/server";
import { resolveIncludeInCost, syncAddOnIncludeFlags } from "@/lib/cost-utils";
import { parseDate } from "@/lib/date";
import { prisma } from "@/lib/prisma";

export async function PUT(request: Request, context: { params: Promise<{ id: string; addonId: string }> }) {
  const { id, addonId } = await context.params;
  const body = await request.json();
  const counted = resolveIncludeInCost(body);
  const addOn = await prisma.addOn.update({
    where: { id: addonId, assetId: id },
    data: {
      type: body.type || null,
      name: body.name,
      amount: Number(body.amount ?? 0),
      purchaseDate: parseDate(body.purchaseDate) ?? new Date(),
      purchaseChannel: body.purchaseChannel || null,
      orderNumber: body.orderNumber || null,
      ...syncAddOnIncludeFlags(counted),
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
