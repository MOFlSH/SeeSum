import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json();
  const counted = body.includeInCost !== false;
  const addOn = await prisma.addOn.create({
    data: {
      assetId: id,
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
