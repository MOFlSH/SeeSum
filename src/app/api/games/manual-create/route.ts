import { NextResponse } from "next/server";
import { manualCreateGameService } from "@/lib/games/manual-create-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const game = await manualCreateGameService.create(body);
    return NextResponse.json(game, { status: 201 });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
