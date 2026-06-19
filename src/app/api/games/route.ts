import { NextResponse } from "next/server";
import { GameService } from "@/lib/game-service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const games = await GameService.list({
      search: searchParams.get("search") ?? undefined,
      platform: searchParams.get("platform") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      mediaFormat: searchParams.get("mediaFormat") ?? undefined,
      region: searchParams.get("region") ?? undefined,
      store: searchParams.get("store") ?? undefined,
      deleted: searchParams.get("deleted") === "true"
    });
    return NextResponse.json(games);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const game = await GameService.create(body);
    return NextResponse.json(game, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
