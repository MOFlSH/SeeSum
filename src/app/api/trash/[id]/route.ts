import { NextResponse } from "next/server";
import { permanentlyDeleteAsset } from "@/lib/trash";

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = await permanentlyDeleteAsset(id);

  if (!result.ok) {
    return NextResponse.json({ error: "Asset not found in trash" }, { status: result.status });
  }

  return NextResponse.json({ ok: true });
}
