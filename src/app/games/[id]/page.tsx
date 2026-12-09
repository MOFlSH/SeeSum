import { notFound } from "next/navigation";
import { GameDetailShell } from "@/components/games/game-detail-shell";
import { gameCatalogService } from "@/lib/games/catalog-service";

export default async function GameDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const game = await gameCatalogService.getById(id);
  if (!game) notFound();

  // 从列表进入时带上来源筛选，返回游戏库恢复分类、筛选与分页。
  const from = typeof query.from === "string" ? query.from : "";
  const sourceQuery = new URLSearchParams(from.startsWith("?") ? from.slice(1) : from).toString();
  return <GameDetailShell game={game} backHref={sourceQuery ? `/games?${sourceQuery}` : "/games"} />;
}
