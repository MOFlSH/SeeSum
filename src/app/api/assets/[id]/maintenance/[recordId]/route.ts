import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}

export async function PUT(request: Request, context: { params: Promise<{ id: string; recordId: string }> }) {
  const { id, recordId } = await context.params;
  const body = await request.json();
  const cost = Number(body.cost ?? 0);
  const record = await prisma.maintenanceRecord.update({
    where: { id: recordId, assetId: id },
    data: {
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

export async function DELETE(_: Request, context: { params: Promise<{ id: string; recordId: string }> }) {
  const { id, recordId } = await context.params;
  await prisma.maintenanceRecord.delete({ where: { id: recordId, assetId: id } });
  return NextResponse.json({ ok: true });
}
