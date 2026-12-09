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
  parseGameListPage,
  serializeGameListState,
  hasNewGameIntent,
  removeNewGameIntent,
  withCategory,
  withPlatform,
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
import { normalizeSelectablePlatform, platformDisplayLabel, platformSelectOptions } from "@/lib/games/platforms";
import { summarizeGameList, type GameListPage } from "@/lib/games/list-summary";
import type { GameDTO, GamePlatformCategory } from "@/lib/games/types";

const GameCatalogDrawer = dynamic(() => import("@/components/games/game-catalog-drawer").then((m) => m.GameCatalogDrawer), { loading: () => null });
const GameCoverDrawer = dynamic(() => import("@/components/games/game-cover-drawer").then((m) => m.GameCoverDrawer), { loading: () => null });
const GameManualCreateDrawer = dynamic(() => import("@/components/games/game-manual-create-drawer").then((m) => m.GameManualCreateDrawer), { loading: () => null });
const GameImportDrawer = dynamic(() => import("@/components/games/game-import-drawer").then((m) => m.GameImportDrawer), { loading: () => null });
const GameOwnershipDrawer = dynamic(() => import("@/components/games/game-ownership-drawer").then((m) => m.GameOwnershipDrawer), { loading: () => null });
const GameWishDrawer = dynamic(() => import("@/components/games/game-wish-drawer").then((m) => m.GameWishDrawer), { loading: () => null });

const TABS: { key: GameListView; label: string }[] = [
  { key: "library", label: "我的游戏" },
  { key: "history", label: "历史" },
  { key: "wishlist", label: "愿望单" }
];

const CATEGORY_TABS: { key: GamePlatformCategory | ""; label: string }[] = [
  { key: "", label: "全部游戏" },
  { key: "console", label: "主机游戏" },
  { key: "pc", label: "PC 游戏" }
];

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

function buildGameLibraryQuery(state: GameListState, page: number) {
  const params = new URLSearchParams(serializeGameListState(state));
  if (page > 1) params.set("page", String(page));
  return params.toString();
}

function buildGameLibraryUrl(state: GameListState, page: number) {
  const query = buildGameLibraryQuery(state, page);
  return query ? `${window.location.pathname}?${query}` : window.location.pathname;
}

class GameListLoadError extends Error {}

export function GameLibraryShell({ initialQuery = "" }: { initialQuery?: string }) {
  const [state, setState] = useState<GameListState>(() =>
    parseGameListState(new URLSearchParams(initialQuery))
  );
  const [games, setGames] = useState<GameDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(() => parseGameListPage(new URLSearchParams(initialQuery)));
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(() => summarizeGameList([]));
  const [debouncedSearch, setDebouncedSearch] = useState(state.search);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [manualCreateOpen, setManualCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<GameDTO | null>(null);
  const [coverGame, setCoverGame] = useState<GameDTO | null>(null);
  const [ownershipGame, setOwnershipGame] = useState<GameDTO | null>(null);
  const [ownershipAcquire, setOwnershipAcquire] = useState(false);
  const [wishGame, setWishGame] = useState<GameDTO | null>(null);
  const [toast, setToast] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  /** 统一提交状态：默认回到第 1 页；离散筛选写入历史以支持前进后退。 */
  function applyState(next: GameListState, options: { history?: boolean; page?: number } = {}) {
    const nextPage = options.page ?? 1;
    setState(next);
    setPage(nextPage);
    if (options.history) {
      window.history.pushState(null, "", buildGameLibraryUrl(next, nextPage));
    }
  }

  function patchState(
    patch: Partial<GameListState>,
    options: { history?: boolean; keepPage?: boolean } = {}
  ) {
    applyState(
      { ...state, ...patch },
      { history: options.history, page: options.keepPage ? page : 1 }
    );
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    window.history.pushState(null, "", buildGameLibraryUrl(state, nextPage));
  }

  function changeCategory(category: GamePlatformCategory | "") {
    applyState(withCategory(state, category), { history: true });
  }

  function clearGameFilter(key: ClearableGameFilterKey) {
    if (key === "platform") {
      applyState(withPlatform(state, "", "library"), { history: true });
      return;
    }
    if (key === "wishPlatform") {
      applyState(withPlatform(state, "", "wishlist"), { history: true });
      return;
    }
    patchState({ [key]: "" } as Partial<GameListState>, { history: true });
  }

  function clearAllGameFilters() {
    applyState({
      ...state,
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
    }, { history: true });
  }

  const isWishlist = state.view === "wishlist";
  const activeFilters = useMemo(() => {
    const filters: Array<{ key: ClearableGameFilterKey; label: string; value: string }> = [];
    if (state.search.trim()) filters.push({ key: "search", label: "名称", value: state.search.trim() });
    if (isWishlist) {
      if (state.wishPriority) filters.push({ key: "wishPriority", label: "优先级", value: optionLabel([{ value: "HIGH", label: "高" }, { value: "MEDIUM", label: "中" }, { value: "LOW", label: "低" }], state.wishPriority) });
      if (state.wishPlatform) filters.push({ key: "wishPlatform", label: "期望平台", value: platformDisplayLabel(state.wishPlatform) });
    } else {
      if (state.platform) filters.push({ key: "platform", label: "平台", value: platformDisplayLabel(state.platform) });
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
    const url = buildGameLibraryUrl(state, page);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== url) window.history.replaceState(null, "", url);
  }, [state, page]);

  // 前进 / 后退恢复分类、筛选与分页，粘贴链接与刷新走同一套解析。
  useEffect(() => {
    function handlePopState() {
      const params = new URLSearchParams(window.location.search);
      const next = parseGameListState(params);
      setState(next);
      setPage(parseGameListPage(params));
      setDebouncedSearch(next.search);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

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
        if (state.category) params.set("category", state.category);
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
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          // 仅校验类错误展示服务端说明；服务不可用等错误保持统一中文提示。
          throw new GameListLoadError(
            res.status === 400 && typeof body?.error === "string"
              ? body.error
              : "游戏库暂时无法加载，请重试。"
          );
        }
        const result: GameListPage = await res.json();
        if (!Array.isArray(result.items)) throw new GameListLoadError("游戏库数据格式无效");
        if (controller.signal.aborted) return;
        setGames(result.items); setTotal(result.total); setSummary(result.summary); setPage(result.page);
      } catch (error) {
        if (isAbortError(error, controller.signal)) return;
        setLoadError(
          error instanceof GameListLoadError ? error.message : "游戏库暂时无法加载，请重试。"
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => abortRequest(controller);
  }, [state.view, state.category, debouncedSearch, state.platform, state.ownershipStatus, state.playStatus, state.acquisitionType, state.mediaFormat, state.store, state.genre, state.ratingMin, state.ratingMax, state.sort, state.wishPriority, state.wishPlatform, reloadToken, page]);

  const sortOptions = isWishlist ? WISH_SORT_OPTIONS : LIBRARY_SORT_OPTIONS;
  const platformOptions = platformSelectOptions({
    category: state.category,
    currentValue: isWishlist ? state.wishPlatform : state.platform,
    includeEmpty: true,
    includeOtherFilter: true,
    emptyLabel: isWishlist ? "全部期望平台" : "全部平台"
  });
  const scopeLabel = state.platform
    ? platformDisplayLabel(state.platform)
    : state.category === "console"
      ? "主机游戏"
      : state.category === "pc"
        ? "PC 游戏"
        : "全部游戏";
  const createPlatformContext = normalizeSelectablePlatform(
    isWishlist ? state.wishPlatform : state.platform
  );
  const listQuery = buildGameLibraryQuery(state, page);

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
        <div className="game-library-category-row">
          <SlidingPills className="segmented-control game-library-category-pills" role="group" aria-label="游戏分类">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.key || "all"}
                type="button"
                aria-pressed={state.category === tab.key}
                className={`segmented-btn ${state.category === tab.key ? "active" : ""}`}
                onClick={() => changeCategory(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </SlidingPills>
          {!isWishlist && (state.category || state.platform) && (
            <span className="game-library-scope-hint">当前范围：{scopeLabel}</span>
          )}
          {isWishlist && (state.category || state.wishPlatform) && (
            <span className="game-library-scope-hint">
              当前范围：{state.wishPlatform ? platformDisplayLabel(state.wishPlatform) : scopeLabel}
            </span>
          )}
        </div>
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
              <CustomSelect name="platform" value={state.platform} onChange={(v) => applyState(withPlatform(state, v, "library"), { history: true })} options={platformOptions} placeholder="全部平台" selectedLabelPrefix="平台：" />
              <CustomSelect name="ownershipStatus" value={state.ownershipStatus} onChange={(v) => patchState({ ownershipStatus: v }, { history: true })} options={emptyOptions(OWNERSHIP_STATUS_OPTIONS)} placeholder="全部持有状态" selectedLabelPrefix="持有状态：" />
              <CustomSelect name="playStatus" value={state.playStatus} onChange={(v) => patchState({ playStatus: v }, { history: true })} options={emptyOptions(PLAY_STATUS_OPTIONS)} placeholder="全部游玩状态" selectedLabelPrefix="游玩状态：" />
              <CustomSelect name="acquisitionType" value={state.acquisitionType} onChange={(v) => patchState({ acquisitionType: v }, { history: true })} options={emptyOptions(ACQUISITION_OPTIONS)} placeholder="全部获得方式" selectedLabelPrefix="获得方式：" />
              <CustomSelect name="mediaFormat" value={state.mediaFormat} onChange={(v) => patchState({ mediaFormat: v }, { history: true })} options={emptyOptions(MEDIA_OPTIONS)} placeholder="全部载体" selectedLabelPrefix="载体：" />
            </>
          ) : (
            <>
              <CustomSelect name="wishPriority" value={state.wishPriority} onChange={(v) => patchState({ wishPriority: v as GameListState["wishPriority"] }, { history: true })} options={[{ value: "", label: "全部优先级" }, { value: "HIGH", label: "高" }, { value: "MEDIUM", label: "中" }, { value: "LOW", label: "低" }]} placeholder="全部优先级" selectedLabelPrefix="优先级：" />
              <CustomSelect name="wishPlatform" value={state.wishPlatform} onChange={(v) => applyState(withPlatform(state, v, "wishlist"), { history: true })} options={platformOptions} placeholder="全部期望平台" selectedLabelPrefix="期望平台：" />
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
                onClick={() => patchState({ view: tab.key, sort: tab.key === "wishlist" ? "priority" : "recent_purchase" }, { history: true })}
              >
                {tab.label}
              </button>
            ))}
          </SlidingPills>
          <div className="game-library-secondary-actions">
            <CustomSelect name="sort" value={state.sort} onChange={(v) => patchState({ sort: v as GameListState["sort"] }, { history: true })} options={sortOptions} selectedLabelPrefix="排序：" />
            <SlidingPills className="segmented-control game-library-view-toggle" role="group" aria-label="视图切换">
              <button type="button" aria-label="封面视图" aria-pressed={state.mode === "grid"} className={`segmented-btn ${state.mode === "grid" ? "active" : ""}`} onClick={() => patchState({ mode: "grid" }, { keepPage: true })}>
                <Icon name="layout-grid-line" size="tag" /><span>卡片</span>
              </button>
              <button type="button" aria-label="表格视图" aria-pressed={state.mode === "table"} className={`segmented-btn ${state.mode === "table" ? "active" : ""}`} onClick={() => patchState({ mode: "table" }, { keepPage: true })}>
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
          listQuery={listQuery}
          onAcquire={(game) => { setOwnershipGame(game); setOwnershipAcquire(true); }}
        />
      ) : (
        <GameLibraryList
          games={games}
          mode={state.mode}
          listQuery={listQuery}
          onEdit={(game) => { setEditingGame(game); setCatalogOpen(true); }}
          onManageCover={(game) => setCoverGame(game)}
          onImport={() => setImportOpen(true)}
          onCreate={() => setManualCreateOpen(true)}
        />
      )}

      <ListPagination page={page} pageSize={48} total={total} loading={loading} onChange={changePage} />
      {catalogOpen && (
        <GameCatalogDrawer
          game={editingGame}
          onClose={() => setCatalogOpen(false)}
          onSaved={(message) => { showToast(message); setReloadToken((value) => value + 1); }}
        />
      )}
      {coverGame && (
        <GameCoverDrawer
          game={coverGame}
          onClose={() => setCoverGame(null)}
          onSaved={(message) => { showToast(message); setReloadToken((value) => value + 1); }}
        />
      )}
      {manualCreateOpen && (
        <GameManualCreateDrawer
          initialPlatform={createPlatformContext}
          initialCategory={state.category}
          onClose={() => setManualCreateOpen(false)}
          onSaved={(_game, message) => {
            showToast(message);
            setReloadToken((value) => value + 1);
            patchState({ view: _game.wish ? "wishlist" : "library", sort: _game.wish ? "priority" : "recent_purchase" });
          }}
        />
      )}
      {importOpen && (
        <GameImportDrawer
          initialPlatform={createPlatformContext}
          initialCategory={state.category}
          onClose={() => setImportOpen(false)}
          onSaved={(message) => { showToast(message); setReloadToken((value) => value + 1); }}
        />
      )}
      {ownershipGame && (
        <GameOwnershipDrawer
          game={ownershipGame}
          acquireMode={ownershipAcquire}
          initialPlatform={ownershipAcquire ? ownershipGame.wish?.desiredPlatform ?? "" : createPlatformContext}
          initialCategory={ownershipAcquire ? "" : state.category}
          onClose={() => { setOwnershipGame(null); setOwnershipAcquire(false); }}
          onSaved={(message) => {
            showToast(message);
            setReloadToken((value) => value + 1);
            if (ownershipAcquire) patchState({ view: "library" });
          }}
        />
      )}
      {wishGame && (
        <GameWishDrawer
          game={wishGame}
          initialPlatform={state.wishPlatform}
          initialCategory={state.category}
          onClose={() => setWishGame(null)}
          onSaved={(message) => { showToast(message); setReloadToken((value) => value + 1); }}
        />
      )}
      {toast && <div className="game-library-toast" role="status">{toast}</div>}
    </section>
  );
}
