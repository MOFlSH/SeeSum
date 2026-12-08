import { NextResponse } from "next/server";
import { gameCatalogService } from "@/lib/games/catalog-service";
import { gameError, toGameErrorResponse } from "@/lib/games/errors";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const game = await gameCatalogService.getById(id);
    if (!game) throw gameError("GAME_NOT_FOUND");
    return NextResponse.json(game);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const game = await gameCatalogService.update(id, body);
    return NextResponse.json(game);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    if (body.action === "trash") {
      const game = await gameCatalogService.softDelete(id);
      return NextResponse.json(game);
    }
    if (body.action === "restore") {
      const game = await gameCatalogService.restore(id);
      return NextResponse.json(game);
    }
    if (body.action === "status") {
      const game = await gameCatalogService.update(id, { playStatus: body.playStatus ?? body.status });
      return NextResponse.json(game);
    }
    if (body.action === "cover") {
      const game = await gameCatalogService.update(id, { coverImage: body.coverImage });
      return NextResponse.json(game);
    }

    return NextResponse.json({ error: "Unsupported action", code: "INVALID_INPUT" }, { status: 400 });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await gameCatalogService.hardDelete(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
