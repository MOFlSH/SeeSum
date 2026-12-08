"use client";

import { ListPagination } from "@/components/list-pagination";
import { SlidingPills } from "@/components/sliding-pills";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { GameLibraryList } from "@/components/games/game-library-list";
import { GameWishList } from "@/components/games/game-wish-list";
import {
  parseGameListState,
  serializeGameListState,
  hasNewGameIntent,
  removeNewGameIntent,
  type GameListState,
  type GameListView
} from "@/components/games/game-list-state";
import {
  gameAcquisitionTypeLabel,
  gameMediaFormatV2Label,
  gameOwnershipStatusLabel,
  gamePlayStatusLabel,
  currency
} from "@/lib/format";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { summarizeGameList, type GameListPage } from "@/lib/games/list-summary";
import type { GameDTO } from "@/lib/games/types";

const GameCatalogDrawer = dynamic(() => import("@/components/games/game-catalog-drawer").then((m) => m.GameCatalogDrawer), { loading: () => null });
const GameManualCreateDrawer = dynamic(() => import("@/components/games/game-manual-create-drawer").then((m) => m.GameManualCreateDrawer), { loading: () => null });
const GameImportDrawer = dynamic(() => import("@/components/games/game-import-drawer").then((m) => m.GameImportDrawer), { loading: () => null });
const GameOwnershipDrawer = dynamic(() => import("@/components/games/game-ownership-drawer").then((m) => m.GameOwnershipDrawer), { loading: () => null });
const GameWishDrawer = dynamic(() => import("@/components/games/game-wish-drawer").then((m) => m.GameWishDrawer), { loading: () => null });

const TABS: { key: GameListView; label: string }[] = [
  { key: "library", label: "我的游戏" },
  { key: "history", label: "历史" },
  { key: "wishlist", label: "愿望单" }
];

const PLATFORM_OPTIONS = ["Steam", "Switch", "PS5", "PS4", "Xbox", "Epic", "GOG", "AppStore", "Other"].map(
  (v) => ({ value: v, label: v })
);
const OWNERSHIP_STATUS_OPTIONS = ["ACTIVE", "SOLD", "RETURNED", "ACCESS_ENDED"].map((v) => ({
  value: v,
  label: gameOwnershipStatusLabel[v] ?? v
}));
const PLAY_STATUS_OPTIONS = ["BACKLOG", "PLAYING", "FINISHED", "COMPLETED", "PAUSED", "DROPPED", "ARCHIVED"].map(
  (v) => ({ value: v, label: gamePlayStatusLabel[v] ?? v })
);
const ACQUISITION_OPTIONS = ["PURCHASED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION", "BORROWED"].map((v) => ({
  value: v,
  label: gameAcquisitionTypeLabel[v] ?? v
}));
const MEDIA_OPTIONS = ["DIGITAL", "CARTRIDGE", "DISC"].map((v) => ({
  value: v,
  label: gameMediaFormatV2Label[v] ?? v
}));
const LIBRARY_SORT_OPTIONS = [
  { value: "recent_purchase", label: "最近购买" },
  { value: "total_invested", label: "累计投入" },
  { value: "current_invested", label: "当前持有投入" },
  { value: "rating", label: "评分" },
  { value: "title", label: "名称" },
  { value: "updated", label: "更新时间" }
];
const WISH_SORT_OPTIONS = [
  { value: "priority", label: "优先级" },
  { value: "target_price", label: "目标价格（按币种）" },
  { value: "wish_created", label: "加入时间" }
];
const EMPTY = [{ value: "", label: "全部" }];

function emptyOptions(options: { value: string; label: string }[]) {
  return [...EMPTY, ...options];
}

function optionLabel(options: { value: string; label: string }[], value: string) {
  return options.find((option) => option.value === value)?.label ?? value;
}

type ClearableGameFilterKey = "search" | "platform" | "ownershipStatus" | "playStatus" | "acquisitionType" | "mediaFormat" | "wishPriority" | "wishPlatform";

export function GameLibraryShell({ initialQuery = "" }: { initialQuery?: string }) {
  const [state, setState] = useState<GameListState>(() =>
    parseGameListState(new URLSearchParams(initialQuery))
  );
  const [games, setGames] = useState<GameDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(() => summarizeGameList([]));
  const [debouncedSearch, setDebouncedSearch] = useState(state.search);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [manualCreateOpen, setManualCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<GameDTO | null>(null);
  const [ownershipGame, setOwnershipGame] = useState<GameDTO | null>(null);
  const [ownershipAcquire, setOwnershipAcquire] = useState(false);
  const [wishGame, setWishGame] = useState<GameDTO | null>(null);
  const [toast, setToast] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  function patchState(patch: Partial<GameListState>) {
    if (Object.keys(patch).some(key => key !== "mode")) setPage(1);
    setState((current) => ({ ...current, ...patch }));
  }

  function clearGameFilter(key: ClearableGameFilterKey) {
    patchState({ [key]: "" } as Partial<GameListState>);
  }

  function clearAllGameFilters() {
    patchState({
      search: "",
      platform: "",
      ownershipStatus: "",
      playStatus: "",
      acquisitionType: "",
      mediaFormat: "",
      store: "",
      genre: "",
      ratingMin: "",
      ratingMax: "",
      wishPriority: "",
      wishPlatform: ""
    });
  }

  const isWishlist = state.view === "wishlist";
  const activeFilters = useMemo(() => {
    const filters: Array<{ key: ClearableGameFilterKey; label: string; value: string }> = [];
    if (state.search.trim()) filters.push({ key: "search", label: "名称", value: state.search.trim() });
    if (isWishlist) {
      if (state.wishPriority) filters.push({ key: "wishPriority", label: "优先级", value: optionLabel([{ value: "HIGH", label: "高" }, { value: "MEDIUM", label: "中" }, { value: "LOW", label: "低" }], state.wishPriority) });
      if (state.wishPlatform) filters.push({ key: "wishPlatform", label: "期望平台", value: state.wishPlatform });
    } else {
      if (state.platform) filters.push({ key: "platform", label: "平台", value: state.platform });
      if (state.ownershipStatus) filters.push({ key: "ownershipStatus", label: "持有状态", value: optionLabel(OWNERSHIP_STATUS_OPTIONS, state.ownershipStatus) });
      if (state.playStatus) filters.push({ key: "playStatus", label: "游玩状态", value: optionLabel(PLAY_STATUS_OPTIONS, state.playStatus) });
      if (state.acquisitionType) filters.push({ key: "acquisitionType", label: "获得方式", value: optionLabel(ACQUISITION_OPTIONS, state.acquisitionType) });
      if (state.mediaFormat) filters.push({ key: "mediaFormat", label: "载体", value: optionLabel(MEDIA_OPTIONS, state.mediaFormat) });
    }
    return filters;
  }, [isWishlist, state]);

  useEffect(() => {
    if (!hasNewGameIntent(initialQuery)) return;
    setManualCreateOpen(true);
    const query = removeNewGameIntent(initialQuery);
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, [initialQuery]);

  useEffect(() => {
    const query = serializeGameListState(state);
    const url = query ? `${window.location.pathname}?${query}` : window.location.pathname;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== url) window.history.replaceState(null, "", url);
  }, [state]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(state.search), 220);
    return () => window.clearTimeout(timer);
  }, [state.search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    async function load() {
      try {
        const params = new URLSearchParams({ view: state.view, page: String(page), pageSize: "48", sort: state.sort });
        if (state.view !== "wishlist") {
          if (debouncedSearch) params.set("search", debouncedSearch);
          if (state.platform) params.set("platform", state.platform);
          if (state.ownershipStatus) params.set("ownershipStatus", state.ownershipStatus);
          if (state.playStatus) params.set("playStatus", state.playStatus);
          if (state.acquisitionType) params.set("acquisitionType", state.acquisitionType);
          if (state.mediaFormat) params.set("mediaFormat", state.mediaFormat);
          if (state.store) params.set("store", state.store);
          if (state.genre) params.set("genre", state.genre);
          if (state.ratingMin) params.set("ratingMin", state.ratingMin);
          if (state.ratingMax) params.set("ratingMax", state.ratingMax);
          if (state.sort !== "recent_purchase") params.set("sort", state.sort);
        } else {
          if (debouncedSearch) params.set("search", debouncedSearch);
          if (state.wishPriority) params.set("wishPriority", state.wishPriority);
          if (state.wishPlatform) params.set("wishPlatform", state.wishPlatform);
        }
        const res = await fetch(`/api/games?${params.toString()}`, { signal: controller.signal });
        if (!res.ok) throw new Error("游戏库数据加载失败");
        const result: GameListPage = await res.json();
        if (!Array.isArray(result.items)) throw new Error("游戏库数据格式无效");
        if (controller.signal.aborted) return;
        setGames(result.items); setTotal(result.total); setSummary(result.summary); setPage(result.page);
      } catch (error) {
        if (isAbortError(error, controller.signal)) return;
        setLoadError("游戏库暂时无法加载，请重试。");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => abortRequest(controller);
  }, [state.view, debouncedSearch, state.platform, state.ownershipStatus, state.playStatus, state.acquisitionType, state.mediaFormat, state.store, state.genre, state.ratingMin, state.ratingMax, state.sort, state.wishPriority, state.wishPlatform, reloadToken, page]);

  const sortOptions = isWishlist ? WISH_SORT_OPTIONS : LIBRARY_SORT_OPTIONS;

  return (
    <section className="game-library-shell">
      <div className="page-head game-library-page-head">
        <div>
          <h1>游戏库</h1>
          <p>管理游戏档案、持有版本、愿望单与相关消费记录。</p>
        </div>
        <div className="game-library-head-actions">
          <button className="btn secondary" type="button" onClick={() => setImportOpen(true)}>
            <Icon name="search-line" size="card" />搜索导入
          </button>
          <button className="btn btn-light" type="button" onClick={() => setManualCreateOpen(true)}>
            <Icon name="add" size="card" />新增游戏
          </button>
        </div>
      </div>

      {!isWishlist && (
        <div className="overview-bar-card game-library-overview-bar">
          <div className="overview-bar-main">
            <div className="overview-bar-main-stat">
              <span className="overview-bar-label">当前收藏</span>
              <strong className="overview-bar-number">{summary.currentCollection}<span className="overview-bar-unit"> 款</span></strong>
            </div>
            <div className="overview-bar-secondary">
              <div className="overview-bar-stat-item">
                <span className="overview-bar-label">当前持有投入</span>
                <strong className="overview-bar-value">{currency(summary.currentInvested)}</strong>
              </div>
              <div className="overview-bar-stat-item">
                <span className="overview-bar-label" title="累计投入减去已回收金额后的净成本">历史真实成本</span>
                <strong className="overview-bar-value">{currency(summary.realCost)}</strong>
              </div>
              <div className="overview-bar-stat-item">
                <span className="overview-bar-label">本年游戏支出</span>
                <strong className="overview-bar-value">{currency(summary.yearSpend)}</strong>
              </div>
            </div>
          </div>
          <div className="overview-bar-status game-library-overview-status" aria-label="游玩状态概览">
            <div className="overview-bar-status-item">
              <span className="overview-bar-dot active" />
              <span className="overview-bar-status-text">在玩 {summary.playing}</span>
            </div>
            <div className="overview-bar-status-item">
              <span className="overview-bar-dot sold" />
              <span className="overview-bar-status-text">已完成 {summary.finished}</span>
            </div>
            <div className="overview-bar-status-item">
              <span className="overview-bar-dot retired" />
              <span className="overview-bar-status-text">待开始 {summary.backlog}</span>
            </div>
          </div>
        </div>
      )}

      <div className="toolbar game-library-toolbar">
        <div className="game-library-filter-row">
          <div className="game-library-search">
            <Icon name="search-line" size="tag" />
            <input
              className="input"
              placeholder="搜索游戏名称…"
              value={state.search}
              onChange={(e) => patchState({ search: e.target.value })}
              aria-label="搜索游戏"
            />
          </div>
          {!isWishlist ? (
            <>
              <CustomSelect name="platform" value={state.platform} onChange={(v) => patchState({ platform: v })} options={emptyOptions(PLATFORM_OPTIONS)} placeholder="全部平台" selectedLabelPrefix="平台：" />
              <CustomSelect name="ownershipStatus" value={state.ownershipStatus} onChange={(v) => patchState({ ownershipStatus: v })} options={emptyOptions(OWNERSHIP_STATUS_OPTIONS)} placeholder="全部持有状态" selectedLabelPrefix="持有状态：" />
              <CustomSelect name="playStatus" value={state.playStatus} onChange={(v) => patchState({ playStatus: v })} options={emptyOptions(PLAY_STATUS_OPTIONS)} placeholder="全部游玩状态" selectedLabelPrefix="游玩状态：" />
              <CustomSelect name="acquisitionType" value={state.acquisitionType} onChange={(v) => patchState({ acquisitionType: v })} options={emptyOptions(ACQUISITION_OPTIONS)} placeholder="全部获得方式" selectedLabelPrefix="获得方式：" />
              <CustomSelect name="mediaFormat" value={state.mediaFormat} onChange={(v) => patchState({ mediaFormat: v })} options={emptyOptions(MEDIA_OPTIONS)} placeholder="全部载体" selectedLabelPrefix="载体：" />
            </>
          ) : (
            <>
              <CustomSelect name="wishPriority" value={state.wishPriority} onChange={(v) => patchState({ wishPriority: v as GameListState["wishPriority"] })} options={[{ value: "", label: "全部优先级" }, { value: "HIGH", label: "高" }, { value: "MEDIUM", label: "中" }, { value: "LOW", label: "低" }]} placeholder="全部优先级" selectedLabelPrefix="优先级：" />
              <CustomSelect name="wishPlatform" value={state.wishPlatform} onChange={(v) => patchState({ wishPlatform: v })} options={emptyOptions(PLATFORM_OPTIONS)} placeholder="全部期望平台" selectedLabelPrefix="期望平台：" />
            </>
          )}
        </div>
        {activeFilters.length > 0 && (
          <div className="game-library-active-filters" aria-label="当前筛选条件">
            <span className="game-library-active-filters-label">当前筛选</span>
            {activeFilters.map((filter) => (
              <button
                className="game-library-filter-chip"
                key={filter.key}
                type="button"
                onClick={() => clearGameFilter(filter.key)}
                aria-label={`移除${filter.label}筛选：${filter.value}`}
                title={`移除${filter.label}筛选`}
              >
                <span>{filter.label}：{filter.value}</span>
                <Icon name="close" size={12} />
              </button>
            ))}
            <button className="game-library-filter-clear" type="button" onClick={clearAllGameFilters}>清空筛选</button>
          </div>
        )}
        <div className="game-library-toolbar-secondary">
          <SlidingPills className="game-library-tabs segmented-control" role="tablist" aria-label="游戏库视图">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={state.view === tab.key}
                className={`segmented-btn ${state.view === tab.key ? "active" : ""}`}
                onClick={() => patchState({ view: tab.key, sort: tab.key === "wishlist" ? "priority" : "recent_purchase" })}
              >
                {tab.label}
              </button>
            ))}
          </SlidingPills>
          <div className="game-library-secondary-actions">
            <CustomSelect name="sort" value={state.sort} onChange={(v) => patchState({ sort: v as GameListState["sort"] })} options={sortOptions} selectedLabelPrefix="排序：" />
            <SlidingPills className="segmented-control game-library-view-toggle" role="group" aria-label="视图切换">
              <button type="button" aria-label="封面视图" aria-pressed={state.mode === "grid"} className={`segmented-btn ${state.mode === "grid" ? "active" : ""}`} onClick={() => patchState({ mode: "grid" })}>
                <Icon name="layout-grid-line" size="tag" /><span>卡片</span>
              </button>
              <button type="button" aria-label="表格视图" aria-pressed={state.mode === "table"} className={`segmented-btn ${state.mode === "table" ? "active" : ""}`} onClick={() => patchState({ mode: "table" })}>
                <Icon name="table-line" size="tag" /><span>列表</span>
              </button>
            </SlidingPills>
          </div>
        </div>
      </div>

      {loadError && <div className="form-error-banner" role="alert"><span>{loadError}</span><button className="btn secondary" type="button" onClick={() => setReloadToken(value => value + 1)}>重试</button></div>}
      {loading ? (
        <div className="game-library-loading card">加载中…</div>
      ) : loadError && games.length === 0 ? null : isWishlist ? (
        <GameWishList
          games={games}
          onAcquire={(game) => { setOwnershipGame(game); setOwnershipAcquire(true); }}
        />
      ) : (
        <GameLibraryList
          games={games}
          mode={state.mode}
          onEdit={(game) => { setEditingGame(game); setCatalogOpen(true); }}
          onImport={() => setImportOpen(true)}
          onCreate={() => setManualCreateOpen(true)}
        />
      )}

      <ListPagination page={page} pageSize={48} total={total} loading={loading} onChange={setPage} />
      {catalogOpen && (
        <GameCatalogDrawer
          game={editingGame}
          onClose={() => setCatalogOpen(false)}
          onSaved={(message) => { showToast(message); setReloadToken((value) => value + 1); }}
        />
      )}
      {manualCreateOpen && (
        <GameManualCreateDrawer
          onClose={() => setManualCreateOpen(false)}
          onSaved={(_game, message) => {
            showToast(message);
            setReloadToken((value) => value + 1);
            patchState({ view: _game.wish ? "wishlist" : "library", sort: _game.wish ? "priority" : "recent_purchase" });
          }}
        />
      )}
      {importOpen && (
        <GameImportDrawer onClose={() => setImportOpen(false)} onSaved={(message) => { showToast(message); setReloadToken((value) => value + 1); }} />
      )}
      {ownershipGame && (
        <GameOwnershipDrawer
          game={ownershipGame}
          acquireMode={ownershipAcquire}
          onClose={() => { setOwnershipGame(null); setOwnershipAcquire(false); }}
          onSaved={(message) => {
            showToast(message);
            setReloadToken((value) => value + 1);
            if (ownershipAcquire) patchState({ view: "library" });
          }}
        />
      )}
      {wishGame && (
        <GameWishDrawer game={wishGame} onClose={() => setWishGame(null)} onSaved={(message) => { showToast(message); setReloadToken((value) => value + 1); }} />
      )}
      {toast && <div className="game-library-toast" role="status">{toast}</div>}
    </section>
  );
}
