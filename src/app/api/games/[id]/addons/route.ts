import { NextResponse } from "next/server";
import { GameService } from "@/lib/game-service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const addOn = await GameService.addAddOn(id, body);
    return NextResponse.json(addOn, { status: 201 });
  } catch (error: any) {
    if (error.message === "GAME_NOT_FOUND") {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
