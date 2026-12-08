"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { GameCard } from "@/components/games/game-card";
import { useContextMenu } from "@/lib/use-context-menu";
import type { GameDTO } from "@/lib/games/types";

export function GameLibraryList({
  games,
  mode,
  onEdit,
  onImport,
  onCreate
}: {
  games: GameDTO[];
  mode: "grid" | "table";
  onEdit: (game: GameDTO) => void;
  onImport?: () => void;
  onCreate?: () => void;
}) {
  const menu = useContextMenu();

  if (games.length === 0) {
    return (
      <div className="card list-empty-state game-library-empty">
        <span className="list-empty-icon"><Icon name="gamepad" size={24} /></span>
        <div className="list-empty-copy">
          <strong>没有符合条件的游戏</strong>
          <p>可以导入 Steam 库、搜索已有条目，或手动新增一款游戏。</p>
        </div>
        {(onImport || onCreate) && (
          <div className="button-row">
            {onImport && <button className="btn soft" type="button" onClick={onImport}>搜索导入</button>}
            {onCreate && <button className="btn" type="button" onClick={onCreate}>新增游戏</button>}
          </div>
        )}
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
                <td><Link className="game-library-table-title" href={`/games/${game.id}`}>{game.title}</Link></td>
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
    <>
      <div className={`game-library-grid${games.length <= 3 ? " is-sparse" : ""}`}>
        {games.map((game) => (
          <GameCard key={game.id} game={game} menu={menu} onEdit={onEdit} />
        ))}
      </div>
      {games.length <= 2 && (onImport || onCreate) && (
        <div className="card game-library-sparse">
          <div className="list-empty-copy">
            <strong>收藏还可以更完整</strong>
            <p>导入 Steam 库可以一次补全持有记录，也可以继续手动新增。</p>
          </div>
        </div>
      )}
    </>
  );
}
