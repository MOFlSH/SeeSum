import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json();
  const cost = Number(body.cost ?? 0);
  const record = await prisma.maintenanceRecord.create({
    data: {
      assetId: id,
      type: body.type,
      date: parseDate(body.date) ?? new Date(),
      cost,
      includeInCost: cost > 0 ? body.includeInCost !== false : Boolean(body.includeInCost),
      provider: body.provider || null,
      description: body.description || null,
      attachment: body.attachment || null
    }
  });
  return NextResponse.json(record);
}
