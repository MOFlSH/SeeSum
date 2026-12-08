import { NextResponse } from "next/server";
import { gameWishService } from "@/lib/games/wish-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const wish = await gameWishService.upsert(id, body);
    return NextResponse.json(wish);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await gameWishService.remove(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
