import { NextResponse } from "next/server";
import { gameAddOnRefundService } from "@/lib/games/add-on-refund-service";
import { toGameErrorResponse } from "@/lib/games/errors";

type Context = { params: Promise<{ id: string; ownershipId: string; addonId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const { id, ownershipId, addonId } = await context.params;
    return NextResponse.json(await gameAddOnRefundService.create(id, ownershipId, addonId, await request.json()), { status: 201 });
  } catch (error) { return toGameErrorResponse(error); }
}
