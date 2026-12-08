import { NextResponse } from "next/server";
import { gameOwnershipService } from "@/lib/games/ownership-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function POST(
  _: Request,
  context: { params: Promise<{ id: string; ownershipId: string }> }
) {
  try {
    const { id, ownershipId } = await context.params;
    const ownership = await gameOwnershipService.endSubscriptionAccess(id, ownershipId);
    return NextResponse.json(ownership);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
