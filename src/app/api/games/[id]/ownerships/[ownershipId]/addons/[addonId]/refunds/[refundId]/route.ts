import { NextResponse } from "next/server";
import { gameAddOnRefundService } from "@/lib/games/add-on-refund-service";
import { restoreAddOnSchema } from "@/lib/games/schemas";
import { toGameErrorResponse } from "@/lib/games/errors";

type Context = { params: Promise<{ id: string; ownershipId: string; addonId: string; refundId: string }> };
export async function PATCH(request: Request, context: Context) {
  try {
    const { id, ownershipId, addonId, refundId } = await context.params;
    return NextResponse.json(await gameAddOnRefundService.update(id, ownershipId, addonId, refundId, await request.json()));
  } catch (error) { return toGameErrorResponse(error); }
}
export async function DELETE(_: Request, context: Context) {
  try {
    const { id, ownershipId, addonId, refundId } = await context.params;
    return NextResponse.json(await gameAddOnRefundService.remove(id, ownershipId, addonId, refundId));
  } catch (error) { return toGameErrorResponse(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    const { id, ownershipId, addonId, refundId } = await context.params;
    restoreAddOnSchema.parse(await request.json());
    return NextResponse.json(await gameAddOnRefundService.restore(id, ownershipId, addonId, refundId));
  } catch (error) { return toGameErrorResponse(error); }
}
