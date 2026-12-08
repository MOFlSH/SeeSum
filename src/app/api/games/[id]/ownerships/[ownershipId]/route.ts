import { NextResponse } from "next/server";
import { gameOwnershipService } from "@/lib/games/ownership-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; ownershipId: string }> }
) {
  try {
    const { id, ownershipId } = await context.params;
    const body = await request.json();
    const ownership = await gameOwnershipService.update(id, ownershipId, body);
    return NextResponse.json(ownership);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

export async function DELETE(
  _: Request,
  context: { params: Promise<{ id: string; ownershipId: string }> }
) {
  try {
    const { id, ownershipId } = await context.params;
    const ownership = await gameOwnershipService.softDelete(id, ownershipId);
    return NextResponse.json(ownership);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
