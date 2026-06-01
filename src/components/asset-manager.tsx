"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import { AssetDrawer } from "@/components/asset-drawer";
import { SubscriptionDrawer } from "@/components/subscription-drawer";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { inclusiveDays, targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import { currency, dailyCost, dateText, statusLabel, daysBetween, assetEndDate } from "@/lib/format";
import type { Asset, Category, Location, Tag } from "@/lib/types";

function getTargetProgress(asset: Asset) {
  if (!asset.purchaseDate) return null;
  const end = assetEndDate(asset);
  const heldDays = inclusiveDays(asset.purchaseDate, end);
  const targetDailyCost = targetDailyCostFromGoal({
    targetType: asset.targetType,
    targetValue: asset.targetValue,
    targetUnit: asset.targetUnit,
    targetDailyCost: asset.targetDailyCost,
    totalCost: asset.price
  });
  const targetDays = targetDailyCost ? Math.ceil(asset.price / targetDailyCost) : 0;
  
  if (targetDays <= 0) return null;
  
  const percentage = Math.min(100, Math.max(0, (heldDays / targetDays) * 100));
  const remainingDays = Math.max(0, Math.ceil(targetDays - heldDays));
  
  return {
    percentage,
    remainingDays,
    targetDays,
    heldDays
  };
}

export function AssetManager({ subscription = false, deleted = false }: { subscription?: boolean; deleted?: boolean }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[]; locations: Location[] }>({ categories: [], tags: [], locations: [] });
  const [view, setView] = useState<"card" | "list">("card");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState({ search: "", categoryId: "", status: "", tagId: "" });
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeMenuAssetId, setActiveMenuAssetId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ x: number, y: number; alignRight: boolean; alignBottom: boolean } | null>(null);
  const touchTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleContextMenu = (e: React.MouseEvent, assetId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const alignRight = e.clientX + 135 > window.innerWidth;
    const alignBottom = e.clientY + 170 > window.innerHeight;
    
    setMenuPosition({ x, y, alignRight, alignBottom });
    setActiveMenuAssetId(assetId);
  };

  const handleTouchStart = (e: React.TouchEvent, assetId: string) => {
    const touch = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;
    const clientX = touch.clientX;
    const clientY = touch.clientY;
    
    if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
    touchTimerRef.current = setTimeout(() => {
      e.preventDefault();
      
      const alignRight = clientX + 135 > window.innerWidth;
      const alignBottom = clientY + 170 > window.innerHeight;
      
      setMenuPosition({ x, y, alignRight, alignBottom });
      setActiveMenuAssetId(assetId);
    }, 600);
  };

  const handleTouchMove = () => {
    if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
  };

  const handleTouchEnd = () => {
    if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
  };

  useEffect(() => {
    const handleGlobalClick = () => setActiveMenuAssetId(null);
    window.addEventListener("click", handleGlobalClick);
    return () => window.removeEventListener("click", handleGlobalClick);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(filters.search), 220);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  async function load(signal?: AbortSignal) {
    const query = new URLSearchParams({ deleted: String(deleted), subscription: String(subscription), ...filters, search: debouncedSearch });
    const assetRes = await fetch(`/api/assets?${query}`, { signal });
    if (signal?.aborted) return;
    setAssets(await assetRes.json());
  }

  async function loadMeta() {
    const metaRes = await fetch("/api/meta");
    setMeta(await metaRes.json());
  }

  useEffect(() => { loadMeta(); }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch((error) => {
      if (error?.name !== "AbortError") console.error(error);
    });
    return () => controller.abort();
  }, [subscription, deleted, debouncedSearch, filters.categoryId, filters.status, filters.tagId]);

  const title = deleted ? "回收站" : subscription ? "订阅服务" : "所有资产";
  const summary = useMemo(() => ({
    amount: assets.reduce((sum, asset) => sum + (asset.status === "SOLD" ? (asset.soldPrice ?? 0) : asset.price), 0),
    daily: assets.reduce((sum, asset) => sum + dailyCost(asset), 0)
  }), [assets]);

  const activeCount = useMemo(() => assets.filter(a => a.status === "ACTIVE").length, [assets]);
  const retiredCount = useMemo(() => assets.filter(a => a.status === "RETIRED").length, [assets]);
  const soldCount = useMemo(() => assets.filter(a => a.status === "SOLD").length, [assets]);

  async function patchAsset(asset: Asset, action: string) {
    await fetch(`/api/assets/${asset.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    load();
  }

  async function deleteForever(asset: Asset) {
    if (!confirm(`永久删除「${asset.name}」？此操作不可恢复。`)) return;
    await fetch(`/api/assets/${asset.id}`, { method: "DELETE" });
    load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">SeeSum v0.1</div>
          <h1>{title}</h1>
          <p>{deleted ? "软删除资产会留在这里，恢复或永久删除都可以在这里完成。" : subscription ? "软件服务独立统计续费周期，不计入实物资产总额。" : "支持卡片视图、列表视图、筛选、编辑与软删除。"}</p>
        </div>
        {!deleted && <button className="btn" onClick={() => { setEditing(null); setOpen(true); }}><Icon name="add" size="card" />新增{subscription ? "订阅" : "资产"}</button>}
      </div>

      <div className="overview-bar-card">
        <div className="overview-bar-main">
          <div className="overview-bar-main-stat">
            <span className="overview-bar-label">金额合计</span>
            <strong className="overview-bar-number">{currency(summary.amount)}</strong>
          </div>
          <div className="overview-bar-secondary">
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">日均成本</span>
              <strong className="overview-bar-value">{currency(summary.daily)}</strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">记录数量</span>
              <strong className="overview-bar-value">{assets.length} <span className="overview-bar-unit">件</span></strong>
            </div>
          </div>
        </div>
        {!deleted && (
          <div className="overview-bar-status">
            <div 
              className={`overview-bar-status-item ${filters.status === "ACTIVE" ? "active" : ""}`}
              onClick={() => setFilters({ ...filters, status: filters.status === "ACTIVE" ? "" : "ACTIVE" })}
            >
              <span className="overview-bar-dot active"></span>
              <span className="overview-bar-status-text">服役中 {activeCount}</span>
            </div>
            <div 
              className={`overview-bar-status-item ${filters.status === "RETIRED" ? "active" : ""}`}
              onClick={() => setFilters({ ...filters, status: filters.status === "RETIRED" ? "" : "RETIRED" })}
            >
              <span className="overview-bar-dot retired"></span>
              <span className="overview-bar-status-text">已退役 {retiredCount}</span>
            </div>
            <div 
              className={`overview-bar-status-item ${filters.status === "SOLD" ? "active" : ""}`}
              onClick={() => setFilters({ ...filters, status: filters.status === "SOLD" ? "" : "SOLD" })}
            >
              <span className="overview-bar-dot sold"></span>
              <span className="overview-bar-status-text">已卖出 {soldCount}</span>
            </div>
          </div>
        )}
      </div>

      {!deleted && (
        <div className="toolbar">
          <input className="input" placeholder="搜索资产名称" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
          <select className="select" value={filters.categoryId} onChange={(event) => setFilters({ ...filters, categoryId: event.target.value })}>
            <option value="">全部分类</option>
            {meta.categories.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
          <select className="select" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
            <option value="">全部状态</option>
            <option value="ACTIVE">服役中</option>
            <option value="RETIRED">已退役</option>
            <option value="SOLD">已卖出</option>
            <option value="LOST">丢失</option>
          </select>
          <select className="select" value={filters.tagId} onChange={(event) => setFilters({ ...filters, tagId: event.target.value })}>
            <option value="">全部标签</option>
            {meta.tags.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
          <div className="segmented-control">
            <button 
              className={`segmented-btn ${view === "card" ? "active" : ""}`} 
              onClick={() => setView("card")}
            >
              <Icon name="layout-grid" size={14} />
              <span>卡片</span>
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
      )}

      {view === "card" ? (
        <div className="asset-grid">
          {assets.map((asset) => {
            const targetProgress = getTargetProgress(asset);
            const totalDays = daysBetween(asset.purchaseDate, assetEndDate(asset));
            
            return (
              <article 
                className="card asset-card" 
                key={asset.id}
                onContextMenu={(e) => handleContextMenu(e, asset.id)}
                onTouchStart={(e) => handleTouchStart(e, asset.id)}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                style={{ zIndex: activeMenuAssetId === asset.id ? 100 : undefined }}
              >
                {/* 第一行：左上角缩略图，右上角状态胶囊 */}
                <div className="asset-card-header-row">
                  <div className={`asset-card-thumbnail-box ${!asset.coverImage ? "no-cover" : ""}`}>
                    <Link href={`/assets/${asset.id}`}>
                      <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} />
                    </Link>
                  </div>
                  
                  <div className="asset-card-top-right" onClick={(e) => e.stopPropagation()}>
                    <span className={`status-badge-capsule ${asset.status.toLowerCase()}`}>
                      <span className="status-dot"></span>
                      {statusLabel[asset.status]}
                    </span>
                  </div>
                </div>

                {/* 浮动右键/长按弹出菜单 */}
                {activeMenuAssetId === asset.id && (
                  <div 
                    className="asset-dropdown-menu"
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute",
                      left: menuPosition ? `${menuPosition.alignRight ? menuPosition.x - 135 : menuPosition.x}px` : undefined,
                      top: menuPosition ? `${menuPosition.alignBottom ? menuPosition.y - 170 : menuPosition.y}px` : undefined,
                      right: "auto",
                      width: "135px",
                      zIndex: 1000
                    }}
                  >
                    <Link href={`/assets/${asset.id}`} onClick={() => setActiveMenuAssetId(null)} className="asset-dropdown-item">
                      <Icon name="eye" size={13} />
                      <span>查看详情</span>
                    </Link>
                    {deleted ? (
                      <>
                        <button 
                          className="asset-dropdown-item" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "restore"); setActiveMenuAssetId(null); }}
                        >
                          <Icon name="refresh" size={13} />
                          <span>恢复资产</span>
                        </button>
                        <button 
                          className="asset-dropdown-item delete" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); deleteForever(asset); setActiveMenuAssetId(null); }}
                        >
                          <Icon name="delete-bin-6" size={13} />
                          <span>永久删除</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button 
                          className="asset-dropdown-item" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditing(asset); setOpen(true); setActiveMenuAssetId(null); }}
                        >
                          <Icon name="pencil" size={13} />
                          <span>编辑资产</span>
                        </button>
                        <button 
                          className="asset-dropdown-item" 
                          onClick={(e) => { 
                            e.preventDefault(); 
                            e.stopPropagation(); 
                            const newStatus = asset.status === "ACTIVE" ? "RETIRED" : "ACTIVE";
                            fetch(`/api/assets/${asset.id}`, {
                              method: "PATCH",
                              headers: { "content-type": "application/json" },
                              body: JSON.stringify({ action: "status", status: newStatus })
                            }).then(() => { load(); setActiveMenuAssetId(null); });
                          }}
                        >
                          <Icon name={asset.status === "ACTIVE" ? "pause" : "play"} size={13} />
                          <span>{asset.status === "ACTIVE" ? "设为已退役" : "恢复服役中"}</span>
                        </button>
                        <button 
                          className="asset-dropdown-item delete" 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "trash"); setActiveMenuAssetId(null); }}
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
                  <Link href={`/assets/${asset.id}`}>
                    <h3 className="asset-card-title-new" title={asset.name}>{asset.name}</h3>
                  </Link>
                  
                  <div className="asset-card-meta-row">
                    <span className="asset-card-purchase-info">
                      {currency(asset.price)} · {totalDays}天
                      {asset.location?.name && ` · ${asset.location.name}`}
                    </span>
                  </div>
                  
                  <div className="asset-card-cost-row">
                    <span className="asset-card-cost-value">
                      {currency(dailyCost(asset))}
                      <span className="asset-card-cost-unit"> /天</span>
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
                        还剩 {targetProgress.remainingDays} 天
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
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <table className="table">
            <thead><tr><th>资产</th><th>分类</th><th>状态</th><th>价格</th><th>购买日期</th><th>位置</th><th>日均</th><th>操作</th></tr></thead>
            <tbody>
              {assets.map((asset) => (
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
                  <td>{dateText(asset.purchaseDate)}</td>
                  <td>{asset.location?.name ?? "-"}</td>
                  <td>{currency(dailyCost(asset))}</td>
                  <td><button className="btn secondary" onClick={() => deleted ? patchAsset(asset, "restore") : (setEditing(asset), setOpen(true))}>{deleted ? "恢复" : "编辑"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {assets.length === 0 && <div className="card empty">还没有记录。</div>}
      {open && (
        subscription ? (
          <SubscriptionDrawer asset={editing} meta={meta} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load(); }} />
        ) : (
          <AssetDrawer asset={editing} meta={meta} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load(); }} />
        )
      )}
    </>
  );
}
