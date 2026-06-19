import { NextResponse } from "next/server";
import { getGameLibrarySummary, getGameRankings, getGameInvestmentTrend, getGameGenreDistribution } from "@/lib/game-metrics";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") ?? "summary";

    if (type === "summary") {
      const summary = await getGameLibrarySummary();
      return NextResponse.json(summary);
    }
    if (type === "rankings") {
      const rankings = await getGameRankings();
      return NextResponse.json(rankings);
    }
    if (type === "trend") {
      const trend = await getGameInvestmentTrend();
      return NextResponse.json(trend);
    }
    if (type === "genres") {
      const genres = await getGameGenreDistribution();
      return NextResponse.json(genres);
    }

    return NextResponse.json({ error: "Unknown type" }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
