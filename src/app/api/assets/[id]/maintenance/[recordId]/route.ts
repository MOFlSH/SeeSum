import { NextResponse } from "next/server";
import { resolveIncludeInCost } from "@/lib/cost-utils";
import { parseDate } from "@/lib/date";
import { prisma } from "@/lib/prisma";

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
      includeInCost: resolveIncludeInCost({ ...body, cost }),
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
