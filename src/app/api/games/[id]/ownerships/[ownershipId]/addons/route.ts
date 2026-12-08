import { NextResponse } from "next/server";
import { gameAddOnService } from "@/lib/games/add-on-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; ownershipId: string }> }
) {
  try {
    const { id, ownershipId } = await context.params;
    const body = await request.json();
    const addOn = await gameAddOnService.create(id, ownershipId, body);
    return NextResponse.json(addOn, { status: 201 });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
