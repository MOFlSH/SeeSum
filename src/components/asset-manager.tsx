"use client";

import { ListPagination } from "@/components/list-pagination";
import { SlidingPills } from "@/components/sliding-pills";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { AssetCover } from "@/components/asset-cover";
import { AssetStatusDrawer } from "@/components/asset-status-drawer";
import { Icon } from "@/components/icon";
import { LocationTreeSelect } from "@/components/location-tree-select";
import { CustomSelect } from "@/components/custom-select";
import { Skeleton } from "@/components/skeleton";
import { assetSortOptions, groupAssetsByCategory, sortAssets, type AssetSortKey } from "@/lib/asset-sort";
import { assetCostBreakdown, currentAssetAmount } from "@/lib/cost-utils";
import { buildTargetProgress } from "@/lib/daily-cost-analysis";
import { lifecycleDateLabels } from "@/lib/date";
import { currency, dailyCost, dateText, statusLabel, assetHeldDays } from "@/lib/format";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { useContextMenu } from "@/lib/use-context-menu";
import type { Asset, AssetListResponse, Category, Location, Tag } from "@/lib/types";

const AssetDrawer = dynamic(() => import("@/components/asset-drawer").then((mod) => mod.AssetDrawer), { loading: () => null });
const SubscriptionDrawer = dynamic(() => import("@/components/subscription-drawer").then((mod) => mod.SubscriptionDrawer), { loading: () => null });

function getTargetProgress(asset: Asset) {
  // 与详情页共用成本基数和目标算法：已卖出时按扣除卖出价后的真实成本计算。
  const breakdown = assetCostBreakdown({
    price: asset.price,
    costTotals: asset.costTotals,
    status: asset.status,
    soldPrice: asset.soldPrice,
    addOns: asset.addOns,
    maintenanceRecords: asset.maintenanceRecords
  });
  return buildTargetProgress({ ...asset, totalCost: breakdown.realCost });
}

function heldDaysText(asset: Asset) {
  if (!asset.purchaseDate) return "待补充购买日期";
  const heldDays = assetHeldDays(asset);
  if (heldDays === null) {
    return asset.status === "ACTIVE" ? "日期待核对" : `待补充${lifecycleDateLabels[asset.status] ?? "结束日期"}`;
  }
  return `${heldDays} 天`;
}

export function AssetManager({ subscription = false, deleted = false }: { subscription?: boolean; deleted?: boolean }) {
  const router = useRouter();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [metaError, setMetaError] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [listSummary, setListSummary] = useState<AssetListResponse["summary"] | null>(null);
  const [statusCounts, setStatusCounts] = useState<AssetListResponse["statusCounts"] | null>(null);
  const [statusChange, setStatusChange] = useState<{ asset: Asset; status: "RETIRED" | "SOLD" | "LOST" } | null>(null);
  const loadVersion = useRef(0);
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[]; locations: Location[] }>({ categories: [], tags: [], locations: [] });
  const [view, setView] = useState<"card" | "list">("card");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [open, setOpen] = useState(false);
  const [initialCategoryId, setInitialCategoryId] = useState("");
  const [filters, updateFilters] = useState({ search: "", categoryId: "", status: "", tagId: "", locationId: "" });
  function setFilters(next: typeof filters | ((current: typeof filters) => typeof filters)) {
    setPage(1);
    updateFilters(next);
  }
  const [sortKey, updateSortKey] = useState<AssetSortKey>("purchase-desc");
  function setSortKey(next: AssetSortKey) { setPage(1); updateSortKey(next); }
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Asset | null>(null);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const toastTimer = useRef(0);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const contextMenu = useContextMenu();

  function rememberCardMenuTrigger(event: ReactMouseEvent<HTMLElement>) {
    returnFocusRef.current = event.currentTarget.closest(".asset-card")?.querySelector<HTMLElement>(".asset-card-menu-btn") ?? null;
  }

  useEffect(() => () => { window.clearTimeout(toastTimer.current); loadVersion.current++; }, []);

  function showToast(message: string, undo?: () => void) {
    setToast({ message, undo });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), undo ? 8000 : 2600);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedCategoryId = params.get("categoryId") ?? "";
    setFilters((current) => ({
      ...current,
      categoryId: params.get("categoryId") ?? current.categoryId,
      tagId: params.get("tagId") ?? current.tagId,
      locationId: params.get("locationId") ?? current.locationId,
      status: params.get("status") ?? current.status,
      search: params.get("search") ?? current.search
    }));
    setInitialCategoryId(!deleted && !subscription ? requestedCategoryId : "");
    if (!deleted && params.get("new") === "1") {
      setEditing(null);
      setOpen(true);
      params.delete("new");
      const query = params.toString();
      router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`);
    }
  }, [deleted, router, subscription]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(filters.search), 220);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  async function load(signal?: AbortSignal) {
    const version = ++loadVersion.current;
    setLoadError(null);
    setLoading(true);
    try {
      const query = new URLSearchParams({ deleted: String(deleted), subscription: String(subscription), ...filters,
        search: debouncedSearch, page: String(page), pageSize: "48", sort: sortKey });
      const assetRes = await fetch(`/api/assets?${query}`, { signal });
      if (!assetRes.ok) throw new Error("资产数据加载失败");
      const result: AssetListResponse | Asset[] = await assetRes.json();
      if (signal?.aborted || version !== loadVersion.current) return;
      if (Array.isArray(result)) {
        setAssets(result); setTotal(result.length); setListSummary(null); setStatusCounts(null);
      } else {
        if (!Array.isArray(result.items)) throw new Error("资产数据格式无效");
        setAssets(result.items); setTotal(result.total); setListSummary(result.summary);
        setStatusCounts(result.statusCounts ?? null); setPage(result.page);
      }
    } catch (error) {
      if (isAbortError(error, signal) || version !== loadVersion.current) return;
      setLoadError("资产暂时无法加载，请重试。");
    } finally {
      if (!signal?.aborted && version === loadVersion.current) setLoading(false);
    }
  }

  const loadRef = useRef(load);
  loadRef.current = load;

  async function loadMeta() {
    setMetaError(false);
    try {
      const metaRes = await fetch("/api/meta");
      if (!metaRes.ok) throw new Error("元数据加载失败");
      setMeta(await metaRes.json());
    } catch { setMetaError(true); }
  }

  useEffect(() => { loadMeta(); }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => {
      abortRequest(controller);
    };
  }, [subscription, deleted, debouncedSearch, filters.categoryId, filters.status, filters.tagId, filters.locationId, page, sortKey]);

  const title = deleted ? "回收站" : subscription ? "订阅服务" : "实物资产";
  const localSummary = useMemo(() => {
    const activeAssets = assets.filter((asset) => asset.status === "ACTIVE");
    return {
      amount: assets.reduce((sum, asset) => sum + currentAssetAmount(asset), 0),
      // 与首页「在用资产日均成本」同一口径：只累加仍在服役且能确定持有期的资产。
      daily: activeAssets.reduce((sum, asset) => sum + (dailyCost(asset) ?? 0), 0),
      activeCount: activeAssets.length
    };
  }, [assets]);
  const summary = listSummary ?? localSummary;
  const hasActiveFilters = Boolean(
    filters.search || filters.categoryId || filters.status || filters.tagId || filters.locationId
  );
  function clearFilters() {
    setFilters({ search: "", categoryId: "", status: "", tagId: "", locationId: "" });
  }
  const sortedAssets = useMemo(() => sortAssets(assets, sortKey), [assets, sortKey]);
  const groupedAssets = useMemo(() => groupAssetsByCategory(assets), [assets]);
  const groupedView = sortKey === "category";
  const cardItems = useMemo(() => groupedView
    ? groupedAssets.flatMap((group) => [
      { kind: "group" as const, id: group.id, name: group.name, count: group.assets.length },
      ...group.assets.map((asset) => ({ kind: "asset" as const, asset }))
    ])
    : sortedAssets.map((asset) => ({ kind: "asset" as const, asset })),
    [groupedAssets, groupedView, sortedAssets]);
  const tableItems = cardItems;

  // 状态入口计数来自接口：保留搜索/分类/标签/位置条件，但不包含当前 status 条件。
  const activeCount = statusCounts?.ACTIVE ?? assets.filter(a => a.status === "ACTIVE").length;
  const retiredCount = statusCounts?.RETIRED ?? assets.filter(a => a.status === "RETIRED").length;
  const soldCount = statusCounts?.SOLD ?? assets.filter(a => a.status === "SOLD").length;

  async function patchAsset(asset: Asset, action: string) {
    const removes = (action === "trash" && !deleted) || (action === "restore" && deleted);
    if (removes) setAssets((items) => items.filter((item) => item.id !== asset.id));
    try {
      const response = await fetch(`/api/assets/${asset.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "操作失败，请重试");
      }
      await loadRef.current();
      if (action === "trash") {
        showToast(`「${asset.name}」已移至回收站`, () => { void patchAsset(asset, "restore"); });
      } else if (action === "restore") {
        showToast(`「${asset.name}」已恢复`);
      }
    } catch (error) {
      await loadRef.current();
      showToast(error instanceof Error ? error.message : "操作失败，请重试");
    }
  }

  async function deleteForever(asset: Asset) {
    setConfirmDelete(null);
    setAssets((items) => items.filter((item) => item.id !== asset.id));
    try {
      const response = await fetch(`/api/assets/${asset.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("永久删除失败，请重试");
      await loadRef.current();
      showToast(`「${asset.name}」已永久删除`);
    } catch (error) {
      await loadRef.current();
      showToast(error instanceof Error ? error.message : "永久删除失败，请重试");
    }
  }

  async function updateStatus(asset: Asset, status: Asset["status"]) {
    setAssets((items) => items.map((item) => item.id === asset.id ? { ...item, status } : item));
    try {
      const response = await fetch(`/api/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "status", status })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "状态更新失败，请重试");
      }
      await loadRef.current();
      showToast(`「${asset.name}」已设为${statusLabel[status]}`);
    } catch (error) {
      await loadRef.current();
      showToast(error instanceof Error ? error.message : "状态更新失败，请重试");
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p>{deleted ? "软删除资产会留在这里，恢复或永久删除都可以在这里完成。" : subscription ? "软件服务独立统计续费周期，不计入实物资产总额。" : "支持卡片视图、列表视图、筛选、编辑与软删除。"}</p>
        </div>
        {!deleted && <button className="btn btn-light" onClick={() => { setEditing(null); setInitialCategoryId(""); setOpen(true); }}><Icon name="add" size="card" />新增{subscription ? "订阅" : "资产"}</button>}
      </div>

      {loadError && <div className="form-error-banner" role="alert"><span>{loadError}</span><button className="btn secondary" type="button" onClick={() => void load()}>重试</button></div>}
      {metaError && <div className="form-error-banner" role="alert"><span>分类、标签和位置暂时无法加载。</span><button className="btn secondary" type="button" onClick={() => void loadMeta()}>重试</button></div>}
      <div className="overview-bar-card">
        <div className="overview-bar-main">
          <div className="overview-bar-main-stat">
            <span className="overview-bar-label">当前持有购入金额</span>
            <strong className="overview-bar-number">{currency(summary.amount)}</strong>
          </div>
          <div className="overview-bar-secondary">
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">在用资产日均成本</span>
              <strong className="overview-bar-value">{currency(summary.daily)}</strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label" title="仍在服役的资产数 / 全部记录数">在用 / 记录</span>
              <strong className="overview-bar-value">{summary.activeCount} / {total} <span className="overview-bar-unit">件</span></strong>
            </div>
          </div>
        </div>
        {!deleted && (
          <div className="overview-bar-status" role="group" aria-label="按状态筛选">
            {([
              { status: "ACTIVE", label: "服役中", count: activeCount, dot: "active" },
              { status: "RETIRED", label: "已退役", count: retiredCount, dot: "retired" },
              { status: "SOLD", label: "已卖出", count: soldCount, dot: "sold" }
            ] as const).map((item) => (
              <button
                key={item.status}
                type="button"
                className={`overview-bar-status-item ${filters.status === item.status ? "active" : ""}`}
                aria-pressed={filters.status === item.status}
                aria-label={`只看${item.label}的资产，当前 ${item.count} 件`}
                onClick={() => setFilters({ ...filters, status: filters.status === item.status ? "" : item.status })}
              >
                <span className={`overview-bar-dot ${item.dot}`}></span>
                <span className="overview-bar-status-text">{item.label} {item.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {!deleted && (
        <div className="toolbar">
          <input className="input" placeholder="搜索资产名称" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} aria-label="搜索资产" />
          <CustomSelect
            value={filters.categoryId}
            onChange={(val) => setFilters({ ...filters, categoryId: val })}
            options={[
              { value: "", label: "全部分类" },
              ...meta.categories.map((item) => ({ value: item.id, label: item.name }))
            ]}
          />
          <CustomSelect
            value={filters.status}
            onChange={(val) => setFilters({ ...filters, status: val })}
            options={[
              { value: "", label: "全部状态" },
              { value: "ACTIVE", label: "服役中" },
              { value: "RETIRED", label: "已退役" },
              { value: "SOLD", label: "已卖出" },
              { value: "LOST", label: "丢失" }
            ]}
          />
          <CustomSelect
            value={filters.tagId}
            onChange={(val) => setFilters({ ...filters, tagId: val })}
            options={[
              { value: "", label: "全部标签" },
              ...meta.tags.map((item) => ({ value: item.id, label: item.name }))
            ]}
          />
          <LocationTreeSelect
            locations={meta.locations}
            value={filters.locationId}
            onChange={(locationId) => setFilters({ ...filters, locationId })}
            placeholder="全部位置"
            allowEmpty
            className="location-select"
          />
        </div>
      )}

      {!deleted && (
        <div className="toolbar-view-row">
          <span className="toolbar-result-count">
            共 {total} 条记录
            {total > assets.length && <span className="toolbar-result-page"> · 本页 {assets.length} 条</span>}
          </span>
          <div className="toolbar-view-actions">
            <CustomSelect
              value={sortKey}
              onChange={(val) => setSortKey(val as AssetSortKey)}
              options={assetSortOptions}
            />
            <SlidingPills className="segmented-control" role="group" aria-label="资产视图">
              <button
                className={`segmented-btn ${view === "card" ? "active" : ""}`}
                aria-pressed={view === "card"}
                onClick={() => setView("card")}
              >
                <Icon name="layout-grid" size={14} />
                <span>卡片</span>
              </button>
              <button
                className={`segmented-btn ${view === "list" ? "active" : ""}`}
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <Icon name="list-check" size={14} />
                <span>列表</span>
              </button>
            </SlidingPills>
          </div>
        </div>
      )}

      {view === "card" ? (
        <div className="asset-grid">
          <h2 className="visually-hidden">{title}列表</h2>
          {cardItems.map((item) => {
            if (item.kind === "group") {
              return (
                <div className="asset-group-heading" key={`group-${item.id}`}>
                  <strong>{item.name}</strong>
                  <span>{item.count} 件</span>
                </div>
              );
            }
            const { asset } = item;
            const targetProgress = getTargetProgress(asset);
            const costPerDay = dailyCost(asset);
            
            return (
              <article 
                className="card asset-card" 
                key={asset.id}
                onContextMenu={(e) => contextMenu.onContextMenu(e, asset.id)}
                onTouchStart={(e) => contextMenu.onTouchStart(e, asset.id)}
                onTouchMove={contextMenu.onTouchMove}
                onTouchEnd={contextMenu.onTouchEnd}
                style={{ zIndex: contextMenu.activeId === asset.id ? 100 : undefined }}
              >
                {/* 第一行：左上角缩略图，右上角状态胶囊 */}
                <div className="asset-card-header-row">
                  <div className={`asset-card-thumbnail-box ${!asset.coverImage ? "no-cover" : ""}`}>
                    <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} />
                  </div>
                  
                  <div className="asset-card-top-right">
                    <button
                      type="button"
                      className="asset-card-menu-btn"
                      aria-label={`打开「${asset.name}」操作菜单`}
                      aria-haspopup="menu"
                      aria-expanded={contextMenu.activeId === asset.id}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (contextMenu.activeId === asset.id) {
                          contextMenu.close();
                        } else {
                          contextMenu.onTrigger(event, asset.id);
                        }
                      }}
                    >
                      <Icon name="more-2-fill" size={15} />
                    </button>
                    <span className={`status-badge-capsule ${asset.status.toLowerCase()}`}>
                      <span className="status-dot"></span>
                      {statusLabel[asset.status]}
                    </span>
                  </div>
                </div>

                {/* 浮动右键/长按弹出菜单 */}
                {contextMenu.activeId === asset.id && (
                  <div 
                    className="asset-dropdown-menu"
                    ref={contextMenu.menuRef}
                    role="menu"
                    aria-label={`${asset.name} 操作`}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.stopPropagation();
                        contextMenu.close();
                      }
                    }}
                    style={{
                      position: "absolute",
                      left: contextMenu.position ? `${contextMenu.position.left}px` : undefined,
                      top: contextMenu.position ? `${contextMenu.position.top}px` : undefined,
                      right: "auto",
                      width: "176px",
                      zIndex: 1000
                    }}
                  >
                    <Link href={`/assets/${asset.id}`} onClick={contextMenu.close} className="asset-dropdown-item" role="menuitem" autoFocus>
                      <Icon name="eye" size={13} />
                      <span>查看详情</span>
                    </Link>
                    {deleted ? (
                      <>
                        <button 
                          className="asset-dropdown-item" role="menuitem" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "restore"); contextMenu.close(); }}
                        >
                          <Icon name="refresh" size={13} />
                          <span>恢复资产</span>
                        </button>
                        <button 
                          className="asset-dropdown-item delete" role="menuitem" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setConfirmDelete(asset); contextMenu.close(); }}
                        >
                          <Icon name="delete-bin-6" size={13} />
                          <span>永久删除</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button 
                          className="asset-dropdown-item" role="menuitem" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); rememberCardMenuTrigger(e); setEditing(asset); setOpen(true); contextMenu.close(); }}
                        >
                          <Icon name="pencil" size={13} />
                          <span>编辑资产</span>
                        </button>
                        {asset.status === "ACTIVE" ? (
                          <>
                            <button
                              className="asset-dropdown-item" role="menuitem"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); rememberCardMenuTrigger(e); contextMenu.close(); setStatusChange({ asset, status: "RETIRED" }); }}
                            >
                              <Icon name="pause" size={13} />
                              <span>设为已退役</span>
                            </button>
                            <button
                              className="asset-dropdown-item" role="menuitem"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); rememberCardMenuTrigger(e); contextMenu.close(); setStatusChange({ asset, status: "SOLD" }); }}
                            >
                              <Icon name="shopping-cart-2" size={13} />
                              <span>记录卖出</span>
                            </button>
                            <button
                              className="asset-dropdown-item" role="menuitem"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); rememberCardMenuTrigger(e); contextMenu.close(); setStatusChange({ asset, status: "LOST" }); }}
                            >
                              <Icon name="error-warning" size={13} />
                              <span>记录丢失</span>
                            </button>
                          </>
                        ) : (
                          <button
                            className="asset-dropdown-item" role="menuitem"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              contextMenu.close();
                              updateStatus(asset, "ACTIVE");
                            }}
                          >
                            <Icon name="play" size={13} />
                            <span>恢复服役中</span>
                          </button>
                        )}
                        <button 
                          className="asset-dropdown-item delete" role="menuitem" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "trash"); contextMenu.close(); }}
                        >
                          <Icon name="delete-bin-6" size={13} />
                          <span>移至回收站</span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* 信息体：名称、次级信息、日均成本大字、目标进度条、底栏标签 */}
                <div className="asset-card-body">
                  <h3 className="asset-card-title-new" title={asset.name}>{asset.name}</h3>
                  
                  <div className="asset-card-meta-row">
                    <span className="asset-card-purchase-info">
                      {currency(asset.price)} · {heldDaysText(asset)}
                      {asset.location?.name && ` · ${asset.location.name}`}
                    </span>
                  </div>
                  
                  <div className="asset-card-cost-row">
                    <span className="asset-card-cost-value">
                      {costPerDay === null ? "—" : currency(costPerDay)}
                      {costPerDay !== null && <span className="asset-card-cost-unit"> /天</span>}
                    </span>
                  </div>

                  {/* 目标折旧达成进度条（若无设定则智能隐藏） */}
                  {targetProgress && (
                    <div className="asset-card-progress-area">
                      <div className="asset-card-progress-track">
                        <div className="asset-card-progress-bar" style={{ width: `${targetProgress.percentage}%` }}></div>
                        <div className="asset-card-progress-pointer" style={{ left: `${targetProgress.percentage}%` }}>
                          <span className="pointer-triangle"></span>
                        </div>
                      </div>
                      <div className="asset-card-progress-label">
                        {targetProgress.ended
                          ? targetProgress.percentage >= 100
                            ? "已达成目标"
                            : `已结束 · 持有 ${targetProgress.heldDays} 天`
                          : `还剩 ${targetProgress.remainingDays} 天`}
                      </div>
                    </div>
                  )}

                  {/* 底部极淡标签 */}
                  {asset.tags.length > 0 && (
                    <div className="asset-card-tags-new">
                      {asset.tags.slice(0, 2).map((item) => (
                        <span className="asset-card-tag-new" key={item.tag.id}>
                          #{item.tag.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <Link
                  className="asset-card-hit-area"
                  href={`/assets/${asset.id}`}
                  aria-label={`查看「${asset.name}」详情`}
                />
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <h2 className="visually-hidden">{title}列表</h2>
          <div className="asset-table-scroll">
            <table className="table">
              <thead><tr><th>资产</th><th>分类</th><th>状态</th><th>价格</th><th>购买日期</th><th>位置</th><th>日均</th><th>操作</th></tr></thead>
            <tbody>
              {tableItems.map((item) => {
                if (item.kind === "group") {
                  return (
                    <tr className="asset-table-group-row" key={`table-group-${item.id}`}>
                      <td colSpan={8}>
                        <strong>{item.name}</strong>
                        <span>{item.count} 件</span>
                      </td>
                    </tr>
                  );
                }
                const { asset } = item;
                const costPerDay = dailyCost(asset);
                return (
                  <tr key={asset.id}>
                    <td>
                      <div className="asset-table-title">
                        <Link href={`/assets/${asset.id}`}><AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="thumb" /></Link>
                        <span><Link href={`/assets/${asset.id}`}>{asset.name}</Link><div className="mono">{asset.assetCode}</div></span>
                      </div>
                    </td>
                    <td>{asset.category?.name ?? "-"}</td>
                    <td><span className="pill">{statusLabel[asset.status]}</span></td>
                    <td>{currency(asset.price)}</td>
                    <td>{asset.purchaseDate ? dateText(asset.purchaseDate) : "待补充"}</td>
                    <td>{asset.location?.name ?? "-"}</td>
                    <td>{costPerDay === null ? "—" : currency(costPerDay)}</td>
                    <td><button className="btn secondary" onClick={() => deleted ? patchAsset(asset, "restore") : (setEditing(asset), setOpen(true))}>{deleted ? "恢复" : "编辑"}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}
      {loading && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 14 }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="card" style={{ height: 240 }} />
          ))}
        </div>
      )}
      {!loading && !loadError && assets.length === 0 && (
        <div className="card list-empty-state">
          <span className="list-empty-icon">
            <Icon name={deleted ? "delete-bin-6" : subscription ? "repeat-2" : "box-3"} size={24} />
          </span>
          <div className="list-empty-copy">
            <strong>
              {hasActiveFilters
                ? "没有符合条件的记录"
                : deleted
                  ? "回收站是空的"
                  : subscription
                    ? "还没有订阅服务"
                    : "还没有实物资产"}
            </strong>
            <p>
              {hasActiveFilters
                ? "调整搜索或筛选条件，或者清空筛选重新查看全部记录。"
                : deleted
                  ? "移入回收站的资产会暂存在这里，可以随时恢复。"
                  : subscription
                    ? "先记录一项持续付费的服务，之后可以在这里核对续费与周期支出。"
                    : "从第一件物品开始，记录购买信息后即可看到日均成本与目标进度。"}
            </p>
          </div>
          {hasActiveFilters ? (
            <button className="btn soft" type="button" onClick={clearFilters}>清空筛选</button>
          ) : !deleted ? (
            <button className="btn" type="button" onClick={() => { setEditing(null); setInitialCategoryId(""); setOpen(true); }}>
              <Icon name="add" size="card" />新增{subscription ? "订阅" : "资产"}
            </button>
          ) : null}
        </div>
      )}
      <ListPagination page={page} pageSize={48} total={total} loading={loading} onChange={setPage} />
      {open && (
        subscription ? (
          <SubscriptionDrawer asset={editing} meta={meta} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); void loadRef.current(); }} />
        ) : (
          <AssetDrawer asset={editing} meta={meta} initialCategoryId={initialCategoryId} returnFocusRef={returnFocusRef} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); void loadRef.current(); }} />
        )
      )}
      {statusChange && (
        <AssetStatusDrawer
          asset={statusChange.asset}
          status={statusChange.status}
          returnFocusRef={returnFocusRef}
          onClose={() => setStatusChange(null)}
          onSaved={() => {
            showToast(`「${statusChange.asset.name}」已设为${statusLabel[statusChange.status]}`);
            setStatusChange(null);
            void loadRef.current();
          }}
        />
      )}
      {confirmDelete && (
        <div className="confirm-dialog-backdrop" onMouseDown={() => setConfirmDelete(null)}>
          <section className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="确认永久删除">
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">Delete Forever</span>
              <h2>永久删除？</h2>
              <p>「{confirmDelete.name}」会被彻底删除，此操作不可恢复。相关维护记录、附加项和附件也会一并移除。</p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" onClick={() => setConfirmDelete(null)} type="button">取消</button>
              <button className="btn danger" onClick={() => deleteForever(confirmDelete)} type="button">永久删除</button>
            </div>
          </section>
        </div>
      )}
      {toast && (
        <div className="asset-toast" role="status">
          {toast.message}
          {toast.undo && <button className="insight-undo-btn" type="button" onClick={toast.undo}>撤销</button>}
        </div>
      )}
    </>
  );
}
