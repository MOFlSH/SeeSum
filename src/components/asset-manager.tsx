"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AssetForm } from "@/components/asset-form";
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

      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <div className="card metric-card"><div className="metric-label">记录数量</div><div className="metric-value">{assets.length}</div></div>
        <div className="card metric-card"><div className="metric-label">金额合计</div><div className="metric-value">{currency(summary.amount)}</div></div>
        <div className="card metric-card"><div className="metric-label">日均成本</div><div className="metric-value">{currency(summary.daily)}</div></div>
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
          <button className="btn soft" onClick={() => setView(view === "card" ? "list" : "card")}><Icon name={view === "card" ? "list-check" : "layout-grid"} size="card" />{view === "card" ? "列表" : "卡片"}</button>
        </div>
      )}

      {view === "card" ? (
        <div className="asset-grid">
          {assets.map((asset) => (
            <article className="card asset-card" key={asset.id}>
              <Link href={`/assets/${asset.id}`}>
                <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} />
              </Link>
              <div>
                <div className="button-row" style={{ justifyContent: "space-between" }}>
                  <Link href={`/assets/${asset.id}`}><h3>{asset.name}</h3></Link>
                  <span className={`pill ${asset.status === "ACTIVE" ? "green" : ""}`}>{statusLabel[asset.status]}</span>
                </div>
                <p>{asset.category?.name ?? "未分类"} · {asset.location?.name ?? "未设置位置"}</p>
              </div>
              <div className="button-row">
                <span className="pill">{currency(asset.price)}</span>
                <span className="pill">{currency(dailyCost(asset))}/日</span>
              </div>
              <div className="button-row">
                {asset.tags.slice(0, 3).map((item) => <span className="pill" key={item.tag.id}>{item.tag.name}</span>)}
              </div>
              <div className="button-row">
                {deleted ? (
                  <>
                    <button className="btn secondary" onClick={() => patchAsset(asset, "restore")}><Icon name="refresh" size="card" />恢复</button>
                    <button className="btn danger" onClick={() => deleteForever(asset)}><Icon name="delete-bin-6" size="card" />永久删除</button>
                  </>
                ) : (
                  <>
                    <button className="btn secondary" onClick={() => { setEditing(asset); setOpen(true); }}><Icon name="pencil" size="card" />编辑</button>
                    <button className="btn secondary" onClick={() => patchAsset(asset, "trash")}><Icon name="delete-bin-6" size="card" />删除</button>
                  </>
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
      {open && <AssetForm asset={editing} meta={meta} subscription={subscription} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load(); }} />}
    </>
  );
}
