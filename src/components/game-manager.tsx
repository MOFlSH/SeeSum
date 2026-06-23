"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { Skeleton } from "@/components/skeleton";
import { calculateGameMetrics, formatPlaytime, isPhysicalMedia } from "@/lib/game-cost";
import { currency, dateText, gameMediaFormatLabel, gameStatusLabel } from "@/lib/format";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import { useContextMenu } from "@/lib/use-context-menu";
import type { Game, GameMediaFormat, GameStatus } from "@/lib/types";

const GameDrawer = dynamic(() => import("@/components/game-drawer").then((mod) => mod.GameDrawer), { loading: () => null });
const GameSearchDrawer = dynamic(() => import("@/components/game-search-drawer").then((mod) => mod.GameSearchDrawer), { loading: () => null });

const PLATFORM_OPTIONS = [
  { value: "", label: "全部平台" },
  { value: "Steam", label: "Steam" },
  { value: "Switch", label: "Nintendo Switch" },
  { value: "PS5", label: "PlayStation 5" },
  { value: "PS4", label: "PlayStation 4" },
  { value: "Xbox", label: "Xbox" },
  { value: "Epic", label: "Epic Games" },
  { value: "GOG", label: "GOG" },
  { value: "AppStore", label: "App Store" },
  { value: "Other", label: "其他" }
];

const STATUS_OPTIONS = [
  { value: "", label: "全部状态" },
  { value: "WISHLIST", label: "想玩" },
  { value: "BACKLOG", label: "已拥有未开始" },
  { value: "PLAYING", label: "在玩" },
  { value: "FINISHED", label: "已通关" },
  { value: "COMPLETED", label: "全收集" },
  { value: "PAUSED", label: "暂停" },
  { value: "DROPPED", label: "弃坑" },
  { value: "ARCHIVED", label: "归档" },
  { value: "SOLD", label: "已卖出" }
];

const MEDIA_FORMAT_OPTIONS = [
  { value: "", label: "全部载体" },
  { value: "Digital", label: "数字版" },
  { value: "Cartridge", label: "卡带" },
  { value: "Disc", label: "光盘" },
  { value: "SubscriptionIncluded", label: "订阅库" },
  { value: "Borrowed", label: "借用" },
  { value: "Gift", label: "礼物" }
];

function statusBadgeClass(status: GameStatus) {
  switch (status) {
    case "PLAYING": return "playing";
    case "FINISHED":
    case "COMPLETED": return "finished";
    case "BACKLOG": return "backlog";
    case "WISHLIST": return "wishlist";
    case "PAUSED":
    case "DROPPED": return "paused";
    case "ARCHIVED": return "archived";
    case "SOLD": return "sold";
    default: return "";
  }
}

export function GameManager() {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [editing, setEditing] = useState<Game | null>(null);
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filters, setFilters] = useState({ search: "", platform: "", status: "", mediaFormat: "" });
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const contextMenu = useContextMenu();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(filters.search), 220);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  async function load(signal?: AbortSignal) {
    try {
      const query = new URLSearchParams({
        search: debouncedSearch,
        platform: filters.platform,
        status: filters.status,
        mediaFormat: filters.mediaFormat
      });
      const res = await fetch(`/api/games?${query}`, { signal });
      const nextGames = await res.json();
      if (signal?.aborted) return;
      setGames(nextGames);
      setLoading(false);
    } catch (error) {
      if (isAbortError(error, signal)) return;
      console.error(error);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => {
      abortRequest(controller);
    };
  }, [debouncedSearch, filters.platform, filters.status, filters.mediaFormat]);

  // 顶部统计
  const stats = useMemo(() => {
    let totalInvested = 0;
    let finishedCount = 0;
    let backlogCount = 0;
    let playingCount = 0;
    let totalPlaytimeMinutes = 0;
    let hourlyCostSum = 0;
    let hourlyCostCount = 0;

    for (const game of games) {
      const metrics = calculateGameMetrics(game);
      totalInvested += metrics.totalInvested;
      totalPlaytimeMinutes += game.playtimeMinutes ?? 0;
      if (metrics.hourlyCost !== null) {
        hourlyCostSum += metrics.hourlyCost;
        hourlyCostCount++;
      }
      if (game.status === "FINISHED" || game.status === "COMPLETED") finishedCount++;
      if (game.status === "BACKLOG") backlogCount++;
      if (game.status === "PLAYING") playingCount++;
    }

    const averageHourlyCost = hourlyCostCount > 0 ? hourlyCostSum / hourlyCostCount : null;
    return {
      totalCount: games.length,
      totalInvested,
      finishedCount,
      backlogCount,
      playingCount,
      averageHourlyCost
    };
  }, [games]);

  async function patchGame(game: Game, action: string, extra?: Record<string, any>) {
    if (action === "trash") {
      setGames((items) => items.filter((item) => item.id !== game.id));
    } else if (action === "status") {
      setGames((items) => items.map((item) => item.id === game.id ? { ...item, status: extra?.status as GameStatus } : item));
    }
    await fetch(`/api/games/${game.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ...extra })
    });
    await load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">SeeSum v0.1</div>
          <h1>游戏库</h1>
          <p>统一管理 Steam、Switch、PlayStation、Xbox 等平台上的游戏资产，独立统计成本与游玩情况。</p>
        </div>
        <div className="button-row" style={{ gap: 8 }}>
          <button className="btn secondary" onClick={() => setSearchOpen(true)}>
            <Icon name="search" size="card" />搜索导入
          </button>
          <button className="btn" onClick={() => { setEditing(null); setOpen(true); }}>
            <Icon name="add" size="card" />新增游戏
          </button>
        </div>
      </div>

      {/* 顶部概览 */}
      <div className="overview-bar-card game-overview-bar">
        <div className="overview-bar-main">
          <div className="overview-bar-main-stat">
            <span className="overview-bar-label">游戏库总投入</span>
            <strong className="overview-bar-number">{currency(stats.totalInvested)}</strong>
          </div>
          <div className="overview-bar-secondary">
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">游戏总数</span>
              <strong className="overview-bar-value">{stats.totalCount} <span className="overview-bar-unit">款</span></strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">已通关</span>
              <strong className="overview-bar-value">{stats.finishedCount} <span className="overview-bar-unit">款</span></strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">平均每小时成本</span>
              <strong className="overview-bar-value">{stats.averageHourlyCost !== null ? currency(stats.averageHourlyCost) : "-"}</strong>
            </div>
          </div>
        </div>
        <div className="overview-bar-status" role="group" aria-label="游戏状态筛选">
          <div
            className={`overview-bar-status-item ${filters.status === "PLAYING" ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, status: filters.status === "PLAYING" ? "" : "PLAYING" })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilters({ ...filters, status: filters.status === "PLAYING" ? "" : "PLAYING" }); } }}
            aria-pressed={filters.status === "PLAYING"}
          >
            <span className="overview-bar-dot active"></span>
            <span className="overview-bar-status-text">在玩 {stats.playingCount}</span>
          </div>
          <div
            className={`overview-bar-status-item ${filters.status === "BACKLOG" ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, status: filters.status === "BACKLOG" ? "" : "BACKLOG" })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilters({ ...filters, status: filters.status === "BACKLOG" ? "" : "BACKLOG" }); } }}
            aria-pressed={filters.status === "BACKLOG"}
          >
            <span className="overview-bar-dot backlog"></span>
            <span className="overview-bar-status-text">积压 {stats.backlogCount}</span>
          </div>
          <div
            className={`overview-bar-status-item ${filters.status === "FINISHED" ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, status: filters.status === "FINISHED" ? "" : "FINISHED" })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilters({ ...filters, status: filters.status === "FINISHED" ? "" : "FINISHED" }); } }}
            aria-pressed={filters.status === "FINISHED"}
          >
            <span className="overview-bar-dot finished"></span>
            <span className="overview-bar-status-text">已通关 {stats.finishedCount}</span>
          </div>
        </div>
      </div>

      {/* 筛选栏 */}
      <div className="toolbar">
        <input
          className="input"
          placeholder="搜索游戏名称"
          value={filters.search}
          onChange={(event) => setFilters({ ...filters, search: event.target.value })}
          aria-label="搜索游戏"
        />
        <CustomSelect
          value={filters.platform}
          onChange={(val) => setFilters({ ...filters, platform: val })}
          options={PLATFORM_OPTIONS}
        />
        <CustomSelect
          value={filters.status}
          onChange={(val) => setFilters({ ...filters, status: val })}
          options={STATUS_OPTIONS}
        />
        <CustomSelect
          value={filters.mediaFormat}
          onChange={(val) => setFilters({ ...filters, mediaFormat: val })}
          options={MEDIA_FORMAT_OPTIONS}
        />
        <div className="segmented-control">
          <button
            className={`segmented-btn ${view === "grid" ? "active" : ""}`}
            onClick={() => setView("grid")}
          >
            <Icon name="layout-grid" size={14} />
            <span>封面</span>
          </button>
          <button
            className={`segmented-btn ${view === "list" ? "active" : ""}`}
            onClick={() => setView("list")}
          >
            <Icon name="list-check" size={14} />
            <span>列表</span>
          </button>
        </div>
      </div>

      {view === "grid" ? (
        <div className="game-grid">
          {games.map((game) => {
            const metrics = calculateGameMetrics(game);
            return (
              <article
                className="card game-card"
                key={game.id}
                onContextMenu={(e) => contextMenu.onContextMenu(e, game.id)}
                onTouchStart={(e) => contextMenu.onTouchStart(e, game.id)}
                onTouchMove={contextMenu.onTouchMove}
                onTouchEnd={contextMenu.onTouchEnd}
                style={{ zIndex: contextMenu.activeId === game.id ? 100 : undefined }}
              >
                <Link href={`/games/${game.id}`} className="game-card-cover">
                  {proxiedCoverUrl(game.coverImage) ? (
                    <img src={proxiedCoverUrl(game.coverImage) ?? undefined} alt={game.title} loading="lazy" decoding="async" />
                  ) : (
                    <div className="game-card-cover-fallback">
                      <Icon name="gamepad" size={32} />
                    </div>
                  )}
                  <span className={`game-status-badge ${statusBadgeClass(game.status)}`}>
                    {gameStatusLabel[game.status] ?? game.status}
                  </span>
                </Link>
                <div className="game-card-body">
                  <Link href={`/games/${game.id}`}>
                    <h3 className="game-card-title" title={game.title}>{game.title}</h3>
                  </Link>
                  <div className="game-card-meta">
                    <span className="game-card-platform">{game.platform}</span>
                    <span className="game-card-media">{gameMediaFormatLabel[game.mediaFormat] ?? game.mediaFormat}</span>
                    {game.region && <span className="game-card-region">{game.region}</span>}
                  </div>
                  <div className="game-card-stats">
                    <div className="game-card-stat">
                      <span className="label">投入</span>
                      <strong>{currency(metrics.totalInvested)}</strong>
                    </div>
                    <div className="game-card-stat">
                      <span className="label">游玩</span>
                      <strong>{formatPlaytime(game.playtimeMinutes)}</strong>
                    </div>
                    <div className="game-card-stat">
                      <span className="label">每小时</span>
                      <strong>{metrics.hourlyCost !== null ? currency(metrics.hourlyCost) : "-"}</strong>
                    </div>
                  </div>
                  <div className="game-card-footer">
                    <span className="game-card-date">{dateText(game.purchaseDate)}</span>
                  </div>
                </div>

                {/* 右键 / 长按菜单 */}
                {contextMenu.activeId === game.id && (
                  <div
                    className="asset-dropdown-menu"
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute",
                      left: contextMenu.position ? `${contextMenu.position.alignRight ? contextMenu.position.x - 135 : contextMenu.position.x}px` : undefined,
                      top: contextMenu.position ? `${contextMenu.position.alignBottom ? contextMenu.position.y - 170 : contextMenu.position.y}px` : undefined,
                      right: "auto",
                      width: "135px",
                      zIndex: 1000
                    }}
                  >
                    <Link href={`/games/${game.id}`} onClick={contextMenu.close} className="asset-dropdown-item">
                      <Icon name="eye" size={13} />
                      <span>查看详情</span>
                    </Link>
                    <button
                      className="asset-dropdown-item"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditing(game); setOpen(true); contextMenu.close(); }}
                    >
                      <Icon name="pencil" size={13} />
                      <span>编辑游戏</span>
                    </button>
                    {game.status !== "PLAYING" && (
                      <button
                        className="asset-dropdown-item"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchGame(game, "status", { status: "PLAYING" }); contextMenu.close(); }}
                      >
                        <Icon name="play" size={13} />
                        <span>标记为在玩</span>
                      </button>
                    )}
                    {game.status !== "FINISHED" && (
                      <button
                        className="asset-dropdown-item"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchGame(game, "status", { status: "FINISHED" }); contextMenu.close(); }}
                      >
                        <Icon name="check" size={13} />
                        <span>标记为已通关</span>
                      </button>
                    )}
                    {isPhysicalMedia(game.mediaFormat) && game.status !== "SOLD" && (
                      <Link
                        href={`/games/${game.id}?action=sell`}
                        onClick={contextMenu.close}
                        className="asset-dropdown-item"
                      >
                        <Icon name="money-cny-circle" size={13} />
                        <span>卖出回血</span>
                      </Link>
                    )}
                    <button
                      className="asset-dropdown-item delete"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchGame(game, "trash"); contextMenu.close(); }}
                    >
                      <Icon name="delete-bin-6" size={13} />
                      <span>移至回收站</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th>游戏</th>
                <th>平台</th>
                <th>载体</th>
                <th>状态</th>
                <th>投入</th>
                <th>游玩时长</th>
                <th>每小时成本</th>
                <th>购买日期</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {games.map((game) => {
                const metrics = calculateGameMetrics(game);
                return (
                  <tr key={game.id}>
                    <td>
                      <div className="asset-table-title">
                        <Link href={`/games/${game.id}`}>
                          {proxiedCoverUrl(game.coverImage) ? (
                            <img src={proxiedCoverUrl(game.coverImage) ?? undefined} alt={game.title} style={{ width: 40, height: 50, objectFit: "cover", borderRadius: 4 }} />
                          ) : (
                            <div style={{ width: 40, height: 50, borderRadius: 4, background: "var(--surface-muted)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              <Icon name="gamepad" size={18} />
                            </div>
                          )}
                        </Link>
                        <span>
                          <Link href={`/games/${game.id}`} style={{ fontWeight: 500 }}>{game.title}</Link>
                          {game.originalTitle && <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>{game.originalTitle}</div>}
                        </span>
                      </div>
                    </td>
                    <td>{game.platform}</td>
                    <td>{gameMediaFormatLabel[game.mediaFormat] ?? game.mediaFormat}</td>
                    <td>
                      <span className={`game-status-badge ${statusBadgeClass(game.status)}`}>
                        {gameStatusLabel[game.status] ?? game.status}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>{currency(metrics.totalInvested)}</td>
                    <td>{formatPlaytime(game.playtimeMinutes)}</td>
                    <td>{metrics.hourlyCost !== null ? currency(metrics.hourlyCost) : "-"}</td>
                    <td>{dateText(game.purchaseDate)}</td>
                    <td>
                      <div className="button-row" style={{ gap: 6 }}>
                        <button
                          className="btn secondary btn-compact"
                          onClick={() => { setEditing(game); setOpen(true); }}
                        >
                          编辑
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {loading && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 14 }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="card" style={{ height: 280 }} />
          ))}
        </div>
      )}
      {!loading && games.length === 0 && <div className="card empty">还没有游戏记录，点击右上角「新增游戏」开始记录你的游戏库。</div>}

      {open && (
        <GameDrawer
          game={editing}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); load(); }}
        />
      )}

      {searchOpen && (
        <GameSearchDrawer
          onClose={() => setSearchOpen(false)}
          onSaved={() => { setSearchOpen(false); load(); }}
        />
      )}
    </>
  );
}
