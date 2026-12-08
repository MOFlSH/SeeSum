"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { GameDTO } from "@/lib/games/types";

const PRIORITY_LABEL: Record<string, string> = { HIGH: "高", MEDIUM: "中", LOW: "低" };

export function GameWishList({
  games,
  onAcquire
}: {
  games: GameDTO[];
  onAcquire: (game: GameDTO) => void;
}) {
  if (games.length === 0) {
    return (
      <div className="card empty game-library-empty">
        愿望单是空的。搜索导入或手动新增游戏后，可将其加入愿望单。
      </div>
    );
  }

  return (
    <div className="game-library-grid">
      {games.map((game) => {
        const wish = game.wish;
        const cover = proxiedCoverUrl(game.coverImage);
        return (
          <div className="game-library-card card" key={game.id}>
            <div className="game-library-card-cover">
              {cover ? (
                <img src={cover} alt={game.title} loading="lazy" />
              ) : (
                <div className="game-card-cover-fallback">
                  <Icon name="star-line" size={32} />
                </div>
              )}
              {wish && (
                <span className={`pill game-status-badge ${wish.priority === "HIGH" ? "wishlist" : wish.priority === "LOW" ? "gray" : "backlog"}`}>
                  {PRIORITY_LABEL[wish.priority] ?? wish.priority} 优先级
                </span>
              )}
            </div>
            <div className="game-library-card-body">
              <div className="game-library-card-title-row">
                <Link className="game-library-card-title" href={`/games/${game.id}`}>
                  {game.title}
                </Link>
                {wish?.targetPrice != null && (
                  <span className="game-library-card-rating">
                    {wish.targetPrice.toFixed(0)}
                    <em>{wish.targetCurrency ?? ""}</em>
                  </span>
                )}
              </div>
              <div className="game-library-card-platforms">
                {wish?.desiredPlatform ? (
                  <span className="pill">{wish.desiredPlatform}</span>
                ) : (
                  <span className="pill gray">未指定平台</span>
                )}
                {wish?.targetPrice != null && (
                  <span className="pill">目标价 {wish.targetPrice.toFixed(0)} {wish.targetCurrency ?? ""}</span>
                )}
              </div>
              {wish?.notes && <p className="game-library-card-notes">{wish.notes}</p>}
              <div className="game-library-card-date">
                <button className="btn small" type="button" onClick={() => onAcquire(game)}>
                  <Icon name="shopping-bag-line" size="tag" />已购入
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
