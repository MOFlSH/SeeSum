import { NextResponse } from "next/server";
import { gameOwnershipService } from "@/lib/games/ownership-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const ownership = await gameOwnershipService.create(id, body);
    return NextResponse.json(ownership, { status: 201 });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
