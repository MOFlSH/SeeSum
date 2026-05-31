"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AssetDrawer } from "@/components/asset-drawer";
import { SubscriptionDrawer } from "@/components/subscription-drawer";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { currency, dailyCost, dateText, statusLabel } from "@/lib/format";
import type { Asset, Category, Location, Tag } from "@/lib/types";

export function AssetManager({ subscription = false, deleted = false }: { subscription?: boolean; deleted?: boolean }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[]; locations: Location[] }>({ categories: [], tags: [], locations: [] });
  const [view, setView] = useState<"card" | "list">("card");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState({ search: "", categoryId: "", status: "", tagId: "" });

  async function load() {
    const query = new URLSearchParams({ deleted: String(deleted), subscription: String(subscription), ...filters });
    const [assetRes, metaRes] = await Promise.all([fetch(`/api/assets?${query}`), fetch("/api/meta")]);
    setAssets(await assetRes.json());
    setMeta(await metaRes.json());
  }

  useEffect(() => { load(); }, [subscription, deleted, filters.search, filters.categoryId, filters.status, filters.tagId]);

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
          {assets.map((asset) => (
            <article className="card asset-card" key={asset.id}>
              <div className="asset-card-cover-wrapper">
                <Link href={`/assets/${asset.id}`}>
                  <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} />
                </Link>
                <div className="asset-card-actions">
                  {deleted ? (
                    <>
                      <button className="action-circle-btn" onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "restore"); }} title="恢复">
                        <Icon name="refresh" size={15} />
                      </button>
                      <button className="action-circle-btn delete" onClick={(e) => { e.preventDefault(); e.stopPropagation(); deleteForever(asset); }} title="永久删除">
                        <Icon name="delete-bin-6" size={15} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="action-circle-btn" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditing(asset); setOpen(true); }} title="编辑">
                        <Icon name="pencil" size={15} />
                      </button>
                      <button className="action-circle-btn delete" onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "trash"); }} title="移至回收站">
                        <Icon name="delete-bin-6" size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="asset-card-content">
                <div className="asset-card-header">
                  <Link href={`/assets/${asset.id}`} style={{ flex: 1, minWidth: 0 }}>
                    <h3 className="asset-card-title">{asset.name}</h3>
                  </Link>
                  <span className={`status-badge ${asset.status.toLowerCase()}`}>
                    {statusLabel[asset.status]}
                  </span>
                </div>
                <div className="asset-card-meta">
                  {asset.category?.name ?? "未分类"} · {asset.location?.name ?? "未设置位置"}
                </div>
                <div className="asset-card-price-row">
                  <span className="asset-card-price">{currency(asset.price)}</span>
                  <span className="asset-card-daily-cost">日均 {currency(dailyCost(asset))}</span>
                </div>
                {asset.tags.length > 0 && (
                  <div className="asset-card-tags">
                    {asset.tags.slice(0, 2).map((item) => (
                      <span className="asset-card-tag" key={item.tag.id}>
                        #{item.tag.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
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
