"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { currency, dateText, gamePlayStatusLabel } from "@/lib/format";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { GameDTO } from "@/lib/games/types";

function playStatusClass(status: string) {
  switch (status) {
    case "PLAYING": return "playing";
    case "FINISHED":
    case "COMPLETED": return "finished";
    case "BACKLOG": return "backlog";
    case "PAUSED":
    case "DROPPED": return "paused";
    case "ARCHIVED": return "archived";
    default: return "";
  }
}

export function GameCard({ game }: { game: GameDTO }) {
  const cover = proxiedCoverUrl(game.coverImage);
  const latestDate =
    game.ownerships.length > 0
      ? game.ownerships
          .map((o) => o.purchaseDate ?? o.updatedAt)
          .filter(Boolean)
          .sort()
          .reverse()[0] ?? game.updatedAt
      : game.updatedAt;

  return (
    <Link className="game-library-card card" href={`/games/${game.id}`}>
      <div className="game-library-card-cover">
        {cover ? (
          <img src={cover} alt={game.title} loading="lazy" />
        ) : (
          <div className="game-card-cover-fallback">
            <Icon name="gamepad" size={32} />
          </div>
        )}
        {game.playStatus && (
          <span className={`pill game-status-badge ${playStatusClass(game.playStatus)}`}>
            {gamePlayStatusLabel[game.playStatus] ?? game.playStatus}
          </span>
        )}
      </div>
      <div className="game-library-card-body">
        <div className="game-library-card-title-row">
          <strong className="game-library-card-title">{game.title}</strong>
          {game.rating != null && (
            <span className="game-library-card-rating">{game.rating.toFixed(1)}<em>/10</em></span>
          )}
        </div>
        <div className="game-library-card-platforms">
          {game.summary.platforms.length > 0 ? (
            game.summary.platforms.map((platform) => (
              <span className="pill" key={platform}>{platform}</span>
            ))
          ) : (
            <span className="pill gray">暂无持有版本</span>
          )}
          {game.summary.allOwnershipCount > 1 && (
            <span className="pill gray">共 {game.summary.allOwnershipCount} 个版本</span>
          )}
        </div>
        <div className="game-library-card-stats">
          <div className="game-library-card-stat">
            <span>当前持有投入</span>
            <strong>{currency(game.summary.currentInvested)}</strong>
          </div>
          <div className="game-library-card-stat">
            <span>累计投入</span>
            <strong>{currency(game.summary.totalInvested)}</strong>
          </div>
        </div>
        <div className="game-library-card-date">
          {game.summary.allOwnershipCount > 0 ? `最近购入 ${dateText(latestDate)}` : `更新于 ${dateText(game.updatedAt)}`}
        </div>
      </div>
    </Link>
  );
}
