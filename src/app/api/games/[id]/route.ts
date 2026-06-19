import { NextResponse } from "next/server";
import { GameService } from "@/lib/game-service";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const game = await GameService.getById(id);
    if (!game) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }
    return NextResponse.json(game);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const game = await GameService.update(id, body);
    return NextResponse.json(game);
  } catch (error: any) {
    if (error.message === "GAME_NOT_FOUND") {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    // 支持的轻量 PATCH action
    if (body.action === "trash") {
      await GameService.softDelete(id);
      return NextResponse.json({ success: true });
    }
    if (body.action === "restore") {
      await GameService.restore(id);
      return NextResponse.json({ success: true });
    }
    if (body.action === "status") {
      const game = await GameService.update(id, { status: body.status });
      return NextResponse.json(game);
    }
    if (body.action === "cover") {
      const game = await GameService.update(id, { coverImage: body.coverImage });
      return NextResponse.json(game);
    }
    if (body.action === "sell") {
      const game = await GameService.update(id, {
        status: "SOLD",
        soldDate: body.soldDate,
        soldPrice: body.soldPrice,
        soldChannel: body.soldChannel
      });
      return NextResponse.json(game);
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error: any) {
    if (error.message === "GAME_NOT_FOUND") {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await GameService.hardDelete(id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
