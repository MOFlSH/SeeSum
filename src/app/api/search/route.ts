import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";

  if (!query) {
    return NextResponse.json({ assets: [], games: [] });
  }

  const [assets, games] = await Promise.all([
    prisma.asset.findMany({
      where: { deletedAt: null, name: { contains: query } },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: {
        id: true,
        name: true,
        isSubscription: true,
        status: true,
        category: { select: { name: true } }
      }
    }),
    prisma.game.findMany({
      where: {
        deletedAt: null,
        OR: [
          { title: { contains: query } },
          { originalTitle: { contains: query } }
        ]
      },
      orderBy: { updatedAt: "desc" },
      take: 4,
      select: { id: true, title: true, platform: true, status: true }
    })
  ]);

  return NextResponse.json({ assets, games });
}
