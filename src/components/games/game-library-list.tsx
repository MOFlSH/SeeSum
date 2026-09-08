"use client";

import { GameCard } from "@/components/games/game-card";
import type { GameDTO } from "@/lib/games/types";

export function GameLibraryList({
  games,
  mode,
  onEdit
}: {
  games: GameDTO[];
  mode: "grid" | "table";
  onEdit: (game: GameDTO) => void;
}) {
  if (games.length === 0) {
    return (
      <div className="card empty game-library-empty">
        没有找到符合条件的游戏。试试调整筛选条件，或手动新增一款游戏。
      </div>
    );
  }

  if (mode === "table") {
    return (
      <div className="card game-library-table">
        <table className="table">
          <thead>
            <tr>
              <th>游戏</th>
              <th>游玩状态</th>
              <th>评分</th>
              <th>平台</th>
              <th>版本</th>
              <th>当前持有投入</th>
              <th>累计投入</th>
              <th>最近购入</th>
            </tr>
          </thead>
          <tbody>
            {games.map((game) => (
              <tr key={game.id}>
                <td><a className="game-library-table-title" href={`/games/${game.id}`}>{game.title}</a></td>
                <td>{game.playStatus}</td>
                <td>{game.rating != null ? game.rating.toFixed(1) : "-"}</td>
                <td>{game.summary.platforms.join(" / ") || "-"}</td>
                <td>{game.summary.allOwnershipCount}</td>
                <td>{game.summary.currentInvested.toFixed(2)}</td>
                <td>{game.summary.totalInvested.toFixed(2)}</td>
                <td>{game.ownerships[0]?.purchaseDate?.slice(0, 10) ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="game-library-grid">
      {games.map((game) => (
        <GameCard key={game.id} game={game} />
      ))}
    </div>
  );
}
