import { NextResponse } from "next/server";
import { restoreAssets } from "@/lib/trash";

export async function POST(request: Request) {
  const body = await request.json();
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((item: unknown): item is string => typeof item === "string" && item.length > 0)
    : [];

  return NextResponse.json(await restoreAssets(ids));
}
