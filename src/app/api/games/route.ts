import { parsePagination } from "@/lib/pagination";
import { NextResponse } from "next/server";
import { gameCatalogService } from "@/lib/games/catalog-service";
import { toGameErrorResponse } from "@/lib/games/errors";
import type { GameListFilters } from "@/lib/games/catalog-service";

function num(value: string | null): number | undefined {
  if (value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const view = searchParams.get("view");
    const categoryValue = searchParams.get("category");
    const filters: GameListFilters = {
      view: view === "history" || view === "wishlist" ? view : "library",
      category: categoryValue === "console" || categoryValue === "pc" ? categoryValue : undefined,
      search: searchParams.get("search") ?? undefined,
      platform: searchParams.get("platform") ?? undefined,
      ownershipStatus: (searchParams.get("ownershipStatus") ?? undefined) as
        | "ACTIVE"
        | "SOLD"
        | "RETURNED"
        | "ACCESS_ENDED"
        | undefined,
      playStatus: (searchParams.get("playStatus") ?? undefined) as
        | "BACKLOG"
        | "PLAYING"
        | "FINISHED"
        | "COMPLETED"
        | "PAUSED"
        | "DROPPED"
        | "ARCHIVED"
        | undefined,
      acquisitionType: (searchParams.get("acquisitionType") ?? undefined) as
        | "PURCHASED"
        | "FREE_CLAIM"
        | "GIFT"
        | "SUBSCRIPTION"
        | "BORROWED"
        | undefined,
      mediaFormat: (searchParams.get("mediaFormat") ?? undefined) as
        | "DIGITAL"
        | "CARTRIDGE"
        | "DISC"
        | undefined,
      store: searchParams.get("store") ?? undefined,
      genre: searchParams.get("genre") ?? undefined,
      ratingMin: num(searchParams.get("ratingMin")),
      ratingMax: num(searchParams.get("ratingMax")),
      sort: (searchParams.get("sort") ?? undefined) as
        | "recent_purchase"
        | "total_invested"
        | "current_invested"
        | "rating"
        | "title"
        | "updated"
        | undefined,
      deleted: searchParams.get("deleted") === "true",
      excludeId: searchParams.get("excludeId") ?? undefined,
      wishPriority: (searchParams.get("wishPriority") ?? undefined) as "HIGH" | "MEDIUM" | "LOW" | undefined,
      wishPlatform: searchParams.get("wishPlatform") ?? undefined
    };
    const pagination = parsePagination(searchParams);
    const games = pagination ? await gameCatalogService.listPage(filters, pagination) : await gameCatalogService.list(filters);
    return NextResponse.json(games);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const game = await gameCatalogService.create(body);
    return NextResponse.json(game, { status: 201 });
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
