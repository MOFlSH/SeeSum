"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { currency, dateText, gamePlayStatusLabel } from "@/lib/format";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { GameDTO } from "@/lib/games/types";

export type GameCardMenu = {
  activeId: string | null;
  position: { x: number; y: number; alignRight: boolean; alignBottom: boolean } | null;
  close: () => void;
  onContextMenu: (event: React.MouseEvent, id: string) => void;
  onTrigger: (event: React.MouseEvent, id: string) => void;
  onTouchStart: (event: React.TouchEvent, id: string) => void;
  onTouchMove: () => void;
  onTouchEnd: () => void;
};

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

export function GameCard({
  game,
  menu,
  onEdit
}: {
  game: GameDTO;
  menu: GameCardMenu;
  onEdit?: (game: GameDTO) => void;
}) {
  const cover = proxiedCoverUrl(game.coverImage);
  const latestDate =
    game.ownerships.length > 0
      ? game.ownerships
          .map((o) => o.purchaseDate ?? o.updatedAt)
          .filter(Boolean)
          .sort()
          .reverse()[0] ?? game.updatedAt
      : game.updatedAt;
  // 单一版本时两笔金额必然相同，只展示一个，避免浪费卡内最贵的一行。
  const showTotalInvested = game.summary.totalInvested !== game.summary.currentInvested;
  const menuOpen = menu.activeId === game.id;

  return (
    <article
      className="game-library-card card"
      onContextMenu={(event) => menu.onContextMenu(event, game.id)}
      onTouchStart={(event) => menu.onTouchStart(event, game.id)}
      onTouchMove={menu.onTouchMove}
      onTouchEnd={menu.onTouchEnd}
      style={{ zIndex: menuOpen ? 100 : undefined }}
    >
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
        <button
          type="button"
          className="game-card-menu-btn"
          aria-label={`打开「${game.title}」操作菜单`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(event) => {
            event.stopPropagation();
            if (menuOpen) menu.close();
            else menu.onTrigger(event, game.id);
          }}
        >
          <Icon name="more-2-fill" size={15} />
        </button>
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
            <span>{showTotalInvested ? "当前持有投入" : "累计投入"}</span>
            <strong>{currency(showTotalInvested ? game.summary.currentInvested : game.summary.totalInvested)}</strong>
          </div>
          {showTotalInvested && (
            <div className="game-library-card-stat">
              <span>累计投入</span>
              <strong>{currency(game.summary.totalInvested)}</strong>
            </div>
          )}
        </div>
        <div className="game-library-card-date">
          {game.summary.allOwnershipCount > 0 ? `最近购入 ${dateText(latestDate)}` : `更新于 ${dateText(game.updatedAt)}`}
        </div>
      </div>

      {menuOpen && (
        <div
          className="asset-dropdown-menu"
          role="menu"
          aria-label={`${game.title} 操作`}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              menu.close();
            }
          }}
          style={{
            position: "absolute",
            left: menu.position ? `${menu.position.alignRight ? menu.position.x - 176 : menu.position.x}px` : undefined,
            top: menu.position ? `${menu.position.alignBottom ? menu.position.y - 150 : menu.position.y}px` : undefined,
            right: "auto",
            width: "176px",
            zIndex: 1000
          }}
        >
          <Link href={`/games/${game.id}`} onClick={menu.close} className="asset-dropdown-item" role="menuitem" autoFocus>
            <Icon name="eye" size={13} />
            <span>查看详情</span>
          </Link>
          {onEdit && (
            <button
              className="asset-dropdown-item"
              role="menuitem"
              onClick={(event) => { event.preventDefault(); event.stopPropagation(); onEdit(game); menu.close(); }}
            >
              <Icon name="pencil" size={13} />
              <span>编辑游戏</span>
            </button>
          )}
        </div>
      )}

      <Link className="game-card-hit-area" href={`/games/${game.id}`} aria-label={`查看「${game.title}」详情`} />
    </article>
  );
}
