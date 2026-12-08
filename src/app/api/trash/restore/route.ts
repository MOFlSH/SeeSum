import { NextResponse } from "next/server";
import { restoreAssets, restoreGames } from "@/lib/trash";

export async function POST(request: Request) {
  const body = await request.json();
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((item: unknown): item is string => typeof item === "string" && item.length > 0)
    : [];
  const type = body.type === "game" ? "game" : "asset";

  const result = type === "game" ? await restoreGames(ids) : await restoreAssets(ids);
  return NextResponse.json(result);
}
