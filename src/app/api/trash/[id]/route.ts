import { NextResponse } from "next/server";
import { permanentlyDeleteAsset, permanentlyDeleteGame } from "@/lib/trash";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const type = new URL(request.url).searchParams.get("type");
  const result = type === "game" ? await permanentlyDeleteGame(id) : await permanentlyDeleteAsset(id);

  if (!result.ok) {
    return NextResponse.json({ error: "Item not found in trash" }, { status: result.status });
  }

  return NextResponse.json({ ok: true });
}
