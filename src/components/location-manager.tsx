"use client";

import { ListPagination } from "@/components/list-pagination";
import { SlidingPills } from "@/components/sliding-pills";
import Link from "next/link";
import type { CSSProperties, FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { LocationTreeSelect, disabledSelfAndDescendants } from "@/components/location-tree-select";
import { taxonomyIcon } from "@/lib/category-icons";
import { buildLocationTree, flattenLocationTree, locationFullPath } from "@/lib/locations";
import { currency, statusLabel } from "@/lib/format";
import type { Location } from "@/lib/types";
import type { LocationAsset, LocationAssetPage, LocationOverview } from "@/lib/location-types";
import { abortRequest, isAbortError } from "@/lib/request-abort";

type LocationDraft = {
  id?: string;
  name: string;
  parentId: string;
  icon: string;
  color: string;
  description: string;
};

const emptyData: LocationOverview = {
  locations: [],
  summary: { locationCount: 0, usedLocationCount: 0, unsetAssetCount: 0, locatedAssetValue: 0 }
};

const locationIcons = [
  { key: "Home", label: "家" },
  { key: "Building", label: "公司" },
  { key: "BookOpen", label: "书房" },
  { key: "Monitor", label: "工位" },
  { key: "Sofa", label: "客厅" },
  { key: "Bed", label: "卧室" },
  { key: "Archive", label: "收纳" },
  { key: "Box", label: "箱子" },
  { key: "Tv", label: "电视柜" },
  { key: "Camera", label: "摄影" },
  { key: "Wrench", label: "工具" },
  { key: "Car", label: "车" },
  { key: "Suitcase", label: "箱包" },
  { key: "Plant", label: "植物" },
  { key: "Shield", label: "防护" }
];

const locationColors = ["#698e79", "#6d8c89", "#7899a0", "#8fa7b0", "#817b96", "#9b8fa5", "#8f7d6a", "#a6937d", "#b9a895", "#9b756d", "#b08379", "#8d8662", "#a49c70", "#81867c", "#989c91"];

function newLocationDraft(parentId = ""): LocationDraft {
  return { name: "", parentId, icon: "Home", color: "#6d8c89", description: "" };
}

function draftFromLocation(location: Location): LocationDraft {
  return {
    id: location.id,
    name: location.name,
    parentId: location.parentId ?? "",
    icon: location.icon ?? "Home",
    color: location.color ?? "#6d8c89",
    description: location.description ?? ""
  };
}

export function LocationManager() {
  const [data, setData] = useState<LocationOverview>(emptyData);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [assetsError, setAssetsError] = useState("");
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetPage, setAssetPage] = useState<LocationAssetPage>({ assets: [], total: 0, page: 1, pageSize: 48 });
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [matchedLocationIds, setMatchedLocationIds] = useState<string[]>([]);
  const [searchError, setSearchError] = useState("");
  const [moveAllLocation, setMoveAllLocation] = useState<Location | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, updateSelectedId] = useState<string>("unset");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<LocationDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Location | null>(null);
  const [moveAssets, setMoveAssets] = useState<LocationAsset[]>([]);
  const [moveToLocationId, setMoveToLocationId] = useState("");
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [assetScope, updateAssetScope] = useState<"direct" | "descendants">("direct");
  function setSelectedId(id: string) { setPage(1); updateSelectedId(id); }
  function setAssetScope(scope: "direct" | "descendants") { setPage(1); updateAssetScope(scope); }
  const [onlyWithAssets, setOnlyWithAssets] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  function load() { setReloadToken(token => token + 1); }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError("");
    async function fetchOverview() {
      try {
        const res = await fetch("/api/locations", { signal: controller.signal });
        if (!res.ok) throw new Error("位置数据加载失败");
        const next: LocationOverview = await res.json();
        if (controller.signal.aborted) return;
        setData(next);
        setExpanded(current => current.size ? current : new Set(next.locations.filter(item => !item.parentId).map(item => item.id)));
      } catch (error) {
        if (!isAbortError(error, controller.signal)) setLoadError("位置统计暂时无法加载，请重试。");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void fetchOverview();
    return () => abortRequest(controller);
  }, [reloadToken]);

  useEffect(() => {
    const controller = new AbortController();
    setAssetsLoading(true); setAssetsError(""); setSelectedAssetIds([]);
    setAssetPage(current => ({ ...current, assets: [] }));
    async function fetchAssets() {
      try {
        const params = new URLSearchParams({ locationId: selectedId, scope: assetScope, page: String(page), pageSize: "48" });
        const res = await fetch(`/api/locations?${params}`, { signal: controller.signal });
        if (!res.ok) throw new Error("位置资产加载失败");
        const next: LocationAssetPage = await res.json();
        if (controller.signal.aborted) return;
        setAssetPage(next); setPage(next.page);
      } catch (error) {
        if (!isAbortError(error, controller.signal)) setAssetsError("资产列表暂时无法加载，请重试。");
      } finally { if (!controller.signal.aborted) setAssetsLoading(false); }
    }
    void fetchAssets();
    return () => abortRequest(controller);
  }, [selectedId, assetScope, page, reloadToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setSearchError("");
    if (!debouncedSearch) { setMatchedLocationIds([]); return; }
    async function findMatches() {
      try {
        const res = await fetch(`/api/locations?search=${encodeURIComponent(debouncedSearch)}`, { signal: controller.signal });
        if (!res.ok) throw new Error("搜索失败");
        const result: { matchedLocationIds: string[] } = await res.json();
        if (!controller.signal.aborted) setMatchedLocationIds(result.matchedLocationIds);
      } catch (error) { if (!isAbortError(error, controller.signal)) setSearchError("资产搜索暂时不可用，请重试。"); }
    }
    void findMatches();
    return () => abortRequest(controller);
  }, [debouncedSearch, reloadToken]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const selected = params.get("selected");
    if (selected) setSelectedId(selected);
  }, []);

  function notice(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  }

  const tree = useMemo(() => buildLocationTree(data.locations), [data.locations]);
  const flatLocations = useMemo(() => flattenLocationTree(tree.roots), [tree.roots]);
  const selectedLocation = selectedId === "unset" ? null : data.locations.find((item) => item.id === selectedId) ?? null;
  const selectedAssets = assetPage.assets;
  const childLocations = selectedLocation ? data.locations.filter((item) => item.parentId === selectedLocation.id) : [];
  const selectedAncestors = useMemo(() => {
    if (!selectedLocation) return [];
    const items: Location[] = [];
    let current: Location | undefined = selectedLocation;
    while (current) {
      items.unshift(current);
      current = current.parentId ? data.locations.find((item) => item.id === current?.parentId) : undefined;
    }
    return items;
  }, [data.locations, selectedLocation]);
  const matchingNodes = useMemo(() => {
    const keyword = debouncedSearch.toLowerCase();
    const ids = new Set(matchedLocationIds);
    if (keyword) {
      for (const node of flatLocations) {
        if (`${node.name}${node.description ?? ""}${node.fullPath}`.toLowerCase().includes(keyword)) ids.add(node.id);
      }
      for (let i = flatLocations.length - 1; i >= 0; i--) {
        const node = flatLocations[i];
        if (ids.has(node.id) && node.parentId) ids.add(node.parentId);
      }
    }
    return ids;
  }, [flatLocations, debouncedSearch, matchedLocationIds]);
  const filteredRoots = tree.roots.filter(root => (!onlyWithAssets || (root.totalAssetCount ?? 0) > 0) &&
    (!debouncedSearch || matchingNodes.has(root.id)));

  useEffect(() => {
    setSelectedAssetIds([]);
    if (selectedLocation && (selectedLocation.childCount ?? 0) > 0) setAssetScope("descendants");
    else setAssetScope("direct");
  }, [selectedId, selectedLocation?.childCount]);

  async function saveLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      const res = await fetch("/api/locations", {
        method: form.id ? "PUT" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form)
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "保存位置失败");
      setForm(null); load(); notice(form.id ? "位置已更新" : "位置已新增");
    } catch (error) { notice(error instanceof Error ? error.message : "保存位置失败，请重试"); }
    finally { setBusy(false); }
  }

  async function deleteLocation(clearAssets = false) {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await fetch("/api/locations", {
        method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: deleteTarget.id, clearAssets })
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "删除位置失败");
      setDeleteTarget(null); setSelectedId("unset"); load(); notice("位置已删除");
    } catch (error) { notice(error instanceof Error ? error.message : "删除位置失败，请重试"); }
    finally { setBusy(false); }
  }

  async function confirmMoveAssets() {
    if (!moveAllLocation && moveAssets.length === 0) return;
    setBusy(true);
    try {
      const res = await fetch("/api/locations", {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify(moveAllLocation
          ? { action: "moveAllAssets", sourceLocationId: moveAllLocation.id, locationId: moveToLocationId }
          : { action: "moveAssets", assetIds: moveAssets.map(asset => asset.id), locationId: moveToLocationId }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "移动资产失败");
      setMoveAssets([]); setMoveAllLocation(null); setMoveToLocationId(""); setSelectedAssetIds([]);
      load(); notice("资产位置已更新");
    } catch (error) { notice(error instanceof Error ? error.message : "移动资产失败，请重试"); }
    finally { setBusy(false); }
  }

  function toggleExpanded(id: string) {
    setExpanded((items) => {
      const next = new Set(items);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expandAll() {
    setExpanded(new Set(data.locations.map((item) => item.id)));
  }

  function collapseAll() {
    setExpanded(new Set(data.locations.filter((item) => !item.parentId).map((item) => item.id)));
  }

  function renderNode(node: ReturnType<typeof buildLocationTree>["roots"][number]) {
    const isOpen = expanded.has(node.id) || Boolean(debouncedSearch);
    const hasChildren = node.children.length > 0;
    if (onlyWithAssets && (node.totalAssetCount ?? 0) === 0) return null;
    if (debouncedSearch && !matchingNodes.has(node.id)) return null;

    return (
      <div className="location-tree-item" key={node.id}>
        <button className={`location-tree-node ${selectedId === node.id ? "active" : ""}`} style={{ paddingLeft: 10 + node.depth * 18 }} onClick={() => setSelectedId(node.id)}>
          <span className="location-tree-toggle" onClick={(event) => { event.stopPropagation(); if (hasChildren) toggleExpanded(node.id); }}>{hasChildren && <Icon name={isOpen ? "arrow-down-s" : "arrow-right-s"} size={14} />}</span>
          <span className="location-node-icon" style={{ "--location-color": node.color ?? "var(--forest)" } as CSSProperties}><Icon name={taxonomyIcon(node.icon ?? "Home")} size={14} /></span>
          <span className="location-node-name">{node.name}</span>
          <em>{node.totalAssetCount ?? 0}</em>
        </button>
        {hasChildren && (
          <div className={`location-tree-children ${isOpen ? "open" : "closed"}`}>
            <div className="location-tree-children-inner">{node.children.map(renderNode)}</div>
          </div>
        )}
      </div>
    );
  }

  function assetCard(asset: LocationAsset) {
    const checked = selectedAssetIds.includes(asset.id);
    return (
      <div className="location-asset-row" key={asset.id}>
        <label className="location-asset-check"><input type="checkbox" checked={checked} onChange={(event) => setSelectedAssetIds((ids) => event.target.checked ? [...ids, asset.id] : ids.filter((id) => id !== asset.id))} /></label>
        <Link href={`/assets/${asset.id}`}><AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="thumb" /></Link>
        <div>
          <Link href={`/assets/${asset.id}`}><strong>{asset.name}</strong></Link>
          <span><i>{asset.category?.name ?? "未分类"}</i><i>{statusLabel[asset.status] ?? asset.status}</i><small>{asset.assetCode}</small></span>
        </div>
        <em>{currency(asset.price)}</em>
        <button className="btn secondary" onClick={() => { setMoveAssets([asset]); setMoveToLocationId(asset.locationId ?? ""); }}>移动位置</button>
      </div>
    );
  }

  return (
    <section className="location-page">
      <div className="page-head location-head">
        <div>
          <div className="breadcrumb">设置 / 位置管理</div>
          <h1>层级位置</h1>
          <p>按家里、公司、房间和容器记录资产所在位置。</p>
        </div>
        <button className="btn" onClick={() => setForm(newLocationDraft(selectedLocation?.id ?? ""))}><Icon name="add" size="card" />新增位置</button>
      </div>

      {loadError && <div className="form-error-banner" role="alert"><span>{loadError}</span><button className="btn secondary" onClick={load}>重试</button></div>}
      <div className="taxonomy-overview">
        <button onClick={() => { setOnlyWithAssets(false); expandAll(); }}><span>位置数量</span><strong>{data.summary.locationCount}</strong></button>
        <button onClick={() => { setOnlyWithAssets(true); expandAll(); }}><span>有资产的位置</span><strong>{data.summary.usedLocationCount}</strong></button>
        <button className="actionable" onClick={() => setSelectedId("unset")}><span>未设置位置资产</span><strong>{data.summary.unsetAssetCount}</strong><small>点击处理</small></button>
        <button onClick={() => expandAll()}><span>位置资产总额</span><strong>{currency(data.summary.locatedAssetValue)}</strong></button>
      </div>

      <div className="location-workbench">
        <aside className="card location-tree-panel">
          <div className="location-tree-head">
            <div><h2>位置树</h2><span>{data.locations.length} 个位置</span></div>
            <div className="location-tree-tools">
              <button onClick={expandAll}>展开全部</button>
              <button onClick={collapseAll}>收起</button>
              <button className={onlyWithAssets ? "active" : ""} onClick={() => setOnlyWithAssets((value) => !value)}>只看有资产</button>
            </div>
          </div>
          <input className="input" placeholder="搜索位置、资产或完整路径" value={search} onChange={(event) => setSearch(event.target.value)} />
          {searchError && <div className="form-error-banner" role="alert"><span>{searchError}</span><button className="btn secondary" onClick={load}>重试</button></div>}
          <div className="location-tree-section-label">待整理</div>
          <button className={`location-tree-node unset ${selectedId === "unset" ? "active" : ""}`} onClick={() => setSelectedId("unset")}>
            <span className="location-tree-toggle"></span>
            <span className="location-node-icon is-unset"><Icon name="question" size={14} /></span>
            <span className="location-node-name">未设置位置</span>
            <em>{data.summary.unsetAssetCount}</em>
          </button>
          <div className="location-tree-list">{filteredRoots.map(renderNode)}</div>
          {!loading && data.locations.length === 0 && <div className="empty">还没有位置。</div>}
        </aside>

        <section className="card location-detail-panel">
          {selectedLocation ? (
            <>
              <div className="location-detail-head">
                <div>
                  <div className="location-breadcrumb">
                    {selectedAncestors.map((item) => <button key={item.id} onClick={() => setSelectedId(item.id)}>{item.name}</button>)}
                  </div>
                  <h2>{selectedLocation.name}</h2>
                  <p>{selectedLocation.parentId ? `上级位置：${locationFullPath(data.locations, selectedLocation.parentId)}` : "顶级位置"} · {selectedLocation.description || "暂无说明"}</p>
                </div>
                <div className="location-actions">
                  <Link className="btn secondary" href={`/assets?locationId=${selectedLocation.id}`}>查看资产</Link>
                  <button className="btn secondary" onClick={() => setForm(newLocationDraft(selectedLocation.id))}>新增子位置</button>
                  <button className="btn secondary" onClick={() => setForm(draftFromLocation(selectedLocation))}>编辑位置</button>
                  <details className="location-more-menu">
                    <summary className="btn secondary">更多</summary>
                    <div>
                      <button onClick={() => { setMoveAllLocation(selectedLocation); setMoveAssets([]); setMoveToLocationId(""); }}>清空本位置资产</button>
                      <button className="danger" onClick={() => setDeleteTarget(selectedLocation)}>删除位置</button>
                    </div>
                  </details>
                </div>
              </div>
              <div className="location-stat-grid">
                <div><span>本位置资产</span><strong>{selectedLocation.directAssetCount ?? 0} 件</strong></div>
                <div><span>含子位置资产</span><strong>{selectedLocation.totalAssetCount ?? 0} 件</strong></div>
                <div><span>本位置金额</span><strong>{currency(selectedLocation.directAssetValue ?? 0)}</strong></div>
                <div><span>含子位置总额</span><strong>{currency(selectedLocation.totalAssetValue ?? 0)}</strong></div>
              </div>
              <div className="location-section">
                <div className="location-section-head"><h3>子位置</h3><button className="btn secondary" onClick={() => setForm(newLocationDraft(selectedLocation.id))}>新增</button></div>
                <div className="location-child-grid">
                  {childLocations.map((child) => (
                    <button className="location-child-card" onClick={() => setSelectedId(child.id)} key={child.id}>
                      <span className="location-node-icon" style={{ "--location-color": child.color ?? "var(--forest)" } as CSSProperties}><Icon name={taxonomyIcon(child.icon ?? "Home")} size={14} /></span>
                      <strong>{child.name}</strong>
                      <em>{child.totalAssetCount ?? 0} 件 · {currency(child.totalAssetValue ?? 0)}</em>
                    </button>
                  ))}
                  {childLocations.length === 0 && <div className="location-empty-state"><strong>暂无子位置</strong><span>可以新增子位置来记录更具体的收纳位置。</span><button className="btn secondary" onClick={() => setForm(newLocationDraft(selectedLocation.id))}>新增子位置</button></div>}
                </div>
              </div>
            </>
          ) : (
            <div className="location-detail-head">
              <div><div className="location-breadcrumb"><button>未归档</button></div><h2>未设置位置资产</h2><p>这些资产还没有记录存放位置，可以批量设置。</p></div>
            </div>
          )}

          <div className="location-section">
            <div className="location-section-head">
              <div>
                <h3>{selectedLocation ? "资产列表" : "未设置位置资产"}</h3>
                {selectedLocation && (
                  <SlidingPills className="segmented-control location-scope-toggle" role="group" aria-label="位置资产范围">
                    <button className={`segmented-btn ${assetScope === "direct" ? "active" : ""}`} aria-pressed={assetScope === "direct"} onClick={() => setAssetScope("direct")}>仅本位置</button>
                    <button className={`segmented-btn ${assetScope === "descendants" ? "active" : ""}`} aria-pressed={assetScope === "descendants"} onClick={() => setAssetScope("descendants")}>包含子位置</button>
                  </SlidingPills>
                )}
              </div>
              <div className="button-row">
                {selectedAssetIds.length > 0 && <button className="btn secondary" onClick={() => setMoveAssets(selectedAssets.filter((asset) => selectedAssetIds.includes(asset.id)))}>批量移动 {selectedAssetIds.length}</button>}
              </div>
            </div>
            {selectedAssetIds.length > 0 && (
              <div className="location-bulk-bar">
                <strong>已选择 {selectedAssetIds.length} 件资产</strong>
                <button onClick={() => setMoveAssets(selectedAssets.filter((asset) => selectedAssetIds.includes(asset.id)))}>批量移动</button>
                <button onClick={() => { setMoveAssets(selectedAssets.filter((asset) => selectedAssetIds.includes(asset.id))); setMoveToLocationId(""); }}>清空位置</button>
                <button onClick={() => setSelectedAssetIds([])}>取消选择</button>
              </div>
            )}
            <div className="location-asset-list">
              {assetsLoading && <p className="muted" role="status">正在加载资产…</p>}
              {assetsError && <div className="form-error-banner" role="alert"><span>{assetsError}</span><button className="btn secondary" onClick={load}>重试</button></div>}
              {selectedAssets.map(assetCard)}
              {!assetsLoading && !assetsError && selectedAssets.length === 0 && (
                <div className="location-empty-state">
                  <strong>{selectedLocation ? "该位置暂无资产" : "暂无未设置位置资产"}</strong>
                  <span>{selectedLocation ? "可以从其它位置移动资产，或新增子位置继续整理。" : "所有资产都已经记录了位置。"}</span>
                  {selectedLocation && <button className="btn secondary" onClick={() => setSelectedId("unset")}>查看未设置位置资产</button>}
                </div>
              )}
            </div>
            <ListPagination page={assetPage.page} pageSize={assetPage.pageSize} total={assetPage.total} loading={assetsLoading} onChange={setPage} />
          </div>
        </section>
      </div>

      {form && (
        <div className="taxonomy-modal-backdrop">
          <form className="taxonomy-modal" onSubmit={saveLocation}>
            <h2>{form.id ? "编辑位置" : "新增位置"}</h2>
            <label>位置名称<input className="input" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
            <label>上级位置
              <LocationTreeSelect locations={data.locations} value={form.parentId} onChange={(parentId) => setForm({ ...form, parentId })} disabledIds={disabledSelfAndDescendants(data.locations, form.id)} />
            </label>
            <label>图标</label>
            <div className="taxonomy-option-grid">
              {locationIcons.map((icon) => (
                <button type="button" className={form.icon === icon.key ? "active" : ""} onClick={() => setForm({ ...form, icon: icon.key })} key={icon.key} title={icon.label} aria-label={icon.label}>
                  <Icon name={taxonomyIcon(icon.key)} size={18} />
                </button>
              ))}
            </div>
            <label>颜色</label>
            <div className="taxonomy-swatch-row">
              {locationColors.map((color) => <button type="button" className={form.color === color ? "active" : ""} style={{ background: color } as CSSProperties} onClick={() => setForm({ ...form, color })} key={color} aria-label={color} />)}
            </div>
            <label>说明<textarea className="textarea" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
            <div className="taxonomy-modal-actions">
              <button className="btn" type="submit" disabled={busy}>{busy ? "保存中" : "保存"}</button>
              <button className="btn secondary" type="button" onClick={() => setForm(null)} disabled={busy}>取消</button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="taxonomy-modal-backdrop">
          <div className="taxonomy-modal">
            <h2>删除位置</h2>
            <p>确定删除「{locationFullPath(data.locations, deleteTarget.id) || deleteTarget.name}」吗？有子位置时不能直接删除；有资产时可以确认后清空这些资产的位置。</p>
            <div className="taxonomy-modal-actions">
              <button className="btn danger" onClick={() => deleteLocation((deleteTarget.directAssetCount ?? 0) > 0)} disabled={busy}>确认删除</button>
              <button className="btn secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>取消</button>
            </div>
          </div>
        </div>
      )}

      {(moveAssets.length > 0 || moveAllLocation) && (
        <div className="taxonomy-modal-backdrop">
          <div className="taxonomy-modal taxonomy-modal-overflow-visible">
            <h2>移动资产</h2>
            <p>将 {moveAllLocation?.directAssetCount ?? moveAssets.length} 件资产移动到新的位置，也可以清空为未设置。</p>
            <label>移动到<LocationTreeSelect locations={data.locations} value={moveToLocationId} onChange={setMoveToLocationId} placeholder="清空为未设置" /></label>
            <div className="taxonomy-modal-actions">
              <button className="btn" onClick={confirmMoveAssets} disabled={busy}>确认移动</button>
              <button className="btn secondary" onClick={() => { setMoveAssets([]); setMoveAllLocation(null); }} disabled={busy}>取消</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="asset-toast taxonomy-toast">{toast}</div>}
    </section>
  );
}
