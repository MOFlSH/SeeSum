import { notFound } from "next/navigation";
import { GameDetailShell } from "@/components/games/game-detail-shell";
import { gameCatalogService } from "@/lib/games/catalog-service";

export default async function GameDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const game = await gameCatalogService.getById(id);
  if (!game) notFound();
  return <GameDetailShell game={game} />;
}
