import { NextResponse } from "next/server";
import { gameCatalogService } from "@/lib/games/catalog-service";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const game = await gameCatalogService.merge(body);
    return NextResponse.json(game);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
