import { NextResponse } from "next/server";
import { gameWishService } from "@/lib/games/wish-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const result = await gameWishService.acquire(id, body);
    return NextResponse.json(result);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
