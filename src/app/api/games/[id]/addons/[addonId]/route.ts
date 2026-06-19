import { NextResponse } from "next/server";
import { GameService } from "@/lib/game-service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string; addonId: string }> }) {
  try {
    const { id, addonId } = await context.params;
    const body = await request.json();
    const addOn = await GameService.updateAddOn(id, addonId, body);
    return NextResponse.json(addOn);
  } catch (error: any) {
    if (error.message === "ADDON_NOT_FOUND") {
      return NextResponse.json({ error: "Add-on not found" }, { status: 404 });
    }
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string; addonId: string }> }) {
  try {
    const { id, addonId } = await context.params;
    await GameService.deleteAddOn(id, addonId);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (error.message === "ADDON_NOT_FOUND") {
      return NextResponse.json({ error: "Add-on not found" }, { status: 404 });
    }
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
