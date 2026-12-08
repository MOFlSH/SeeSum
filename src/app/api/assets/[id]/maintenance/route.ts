import { NextResponse } from "next/server";
import { resolveIncludeInCost } from "@/lib/cost-utils";
import { parseDate } from "@/lib/date";
import { prisma } from "@/lib/prisma";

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
      includeInCost: resolveIncludeInCost({ ...body, cost }),
      provider: body.provider || null,
      description: body.description || null,
      attachment: body.attachment || null
    }
  });
  return NextResponse.json(record);
}
