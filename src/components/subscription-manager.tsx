"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import { SubscriptionDrawer } from "@/components/subscription-drawer";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { currency, dailyCost, dateText, daysBetween } from "@/lib/format";
import type { Asset, Category, Location, Tag } from "@/lib/types";

function getSubscriptionProgress(asset: Asset) {
  if (asset.billingCycle === "ONE_TIME" || !asset.nextRenewalDate || !asset.purchaseDate) return null;
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const renewal = new Date(asset.nextRenewalDate);
  renewal.setHours(0, 0, 0, 0);
  
  let cycleDays = 30;
  switch (asset.billingCycle) {
    case "MONTHLY": cycleDays = 30; break;
    case "QUARTERLY": cycleDays = 90; break;
    case "HALF_YEARLY": cycleDays = 180; break;
    case "YEARLY": cycleDays = 365; break;
    case "CUSTOM": default: cycleDays = 30; break;
  }
  
  const remainingDays = Math.ceil((renewal.getTime() - today.getTime()) / 86400000);
  const elapsedDays = Math.max(0, cycleDays - remainingDays);
  const percentage = Math.min(100, Math.max(0, (elapsedDays / cycleDays) * 100));
  
  return {
    percentage,
    remainingDays,
    cycleDays,
    elapsedDays
  };
}

export function SubscriptionManager() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[]; locations: Location[] }>({ categories: [], tags: [], locations: [] });
  const [view, setView] = useState<"card" | "list">("card");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState({ search: "", status: "", billingCycle: "", autoRenew: "", tagId: "" });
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
    const query = new URLSearchParams({ subscription: "true", search: debouncedSearch, tagId: filters.tagId });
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
  }, [debouncedSearch, filters.tagId]);

  // Dynamic statistics calculations
  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let monthlySpend = 0;
    let annualSpend = 0;
    let activeCount = 0;
    let upcomingCount = 0;
    let autoRenewCount = 0;
    let retiredCount = 0;

    assets.forEach(asset => {
      if (asset.status === "ACTIVE") {
        if (asset.billingCycle !== "ONE_TIME") {
          activeCount++;
          
          // Cost conversion
          const price = asset.price;
          let mCost = 0;
          let aCost = 0;
          
          switch (asset.billingCycle) {
            case "MONTHLY":
              mCost = price;
              aCost = price * 12;
              break;
            case "QUARTERLY":
              mCost = price / 3;
              aCost = price * 4;
              break;
            case "HALF_YEARLY":
              mCost = price / 6;
              aCost = price * 2;
              break;
            case "YEARLY":
              mCost = price / 12;
              aCost = price;
              break;
            case "CUSTOM":
            default:
              mCost = price;
              aCost = price;
              break;
          }
          
          monthlySpend += mCost;
          annualSpend += aCost;

          if (asset.autoRenew) {
            autoRenewCount++;
          }

          // Upcoming in next 30 days check
          if (asset.nextRenewalDate) {
            const renewal = new Date(asset.nextRenewalDate);
            renewal.setHours(0, 0, 0, 0);
            const diffTime = renewal.getTime() - today.getTime();
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            if (diffDays >= 0 && diffDays <= 30) {
              upcomingCount++;
            }
          }
        }
      } else if (asset.status === "RETIRED") {
        retiredCount++;
      }
    });

    return {
      monthlySpend,
      annualSpend,
      activeCount,
      upcomingCount,
      autoRenewCount,
      retiredCount
    };
  }, [assets]);

  // Client-side filtering
  const filteredAssets = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return assets.filter(asset => {
      // Status filter
      if (filters.status) {
        if (filters.status === "ACTIVE") {
          const isExpired = asset.nextRenewalDate ? new Date(asset.nextRenewalDate).getTime() < today.getTime() : false;
          if (asset.status !== "ACTIVE" || asset.billingCycle === "ONE_TIME" || isExpired) return false;
        } else if (filters.status === "RETIRED") {
          if (asset.status !== "RETIRED") return false;
        } else if (filters.status === "UPCOMING") {
          if (asset.status !== "ACTIVE" || asset.billingCycle === "ONE_TIME" || !asset.nextRenewalDate) return false;
          const diffTime = new Date(asset.nextRenewalDate).getTime() - today.getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          if (diffDays < 0 || diffDays > 30) return false;
        } else if (filters.status === "EXPIRED") {
          if (asset.status !== "ACTIVE" || asset.billingCycle === "ONE_TIME" || !asset.nextRenewalDate) return false;
          const diffTime = new Date(asset.nextRenewalDate).getTime() - today.getTime();
          if (diffTime >= 0) return false;
        }
      }

      // Billing Cycle filter
      if (filters.billingCycle && asset.billingCycle !== filters.billingCycle) return false;

      // Auto Renew filter
      if (filters.autoRenew) {
        const auto = filters.autoRenew === "true";
        if (asset.autoRenew !== auto || asset.billingCycle === "ONE_TIME") return false;
      }

      return true;
    });
  }, [assets, filters]);

  async function toggleStatus(asset: Asset) {
    const newStatus = asset.status === "ACTIVE" ? "RETIRED" : "ACTIVE";
    await fetch(`/api/assets/${asset.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "status", status: newStatus })
    });
    load();
  }

  async function patchAsset(asset: Asset, action: string) {
    await fetch(`/api/assets/${asset.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action })
    });
    load();
  }

  const cycleLabels: Record<string, string> = {
    MONTHLY: "每月",
    QUARTERLY: "每季度",
    HALF_YEARLY: "每半年",
    YEARLY: "每年",
    ONE_TIME: "一次性买断",
    CUSTOM: "自定义周期"
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">SeeSum v0.1</div>
          <h1>订阅服务</h1>
          <p>统一管理持续付费的软件、会员与云服务，不计入实物资产总额。</p>
        </div>
        <button className="btn" onClick={() => { setEditing(null); setOpen(true); }}><Icon name="add" size="card" />新增订阅</button>
      </div>

      {/* Youshu-style Subscription Overview Grid */}
      <div className="subscription-overview-grid">
        <div className="subscription-main-card">
          <div className="subscription-main-val-container">
            <span className="overview-bar-label">周期性预计支出</span>
            <strong className="subscription-main-num">{currency(stats.monthlySpend)} <span style={{ fontSize: 16, fontWeight: 400, color: "var(--muted)" }}>/ 月</span></strong>
          </div>
          <div className="subscription-main-subtext">
            估算年度订阅总支出：<strong>{currency(stats.annualSpend)} / 年</strong>
          </div>
        </div>
        
        <div className="subscription-stats-matrix">
          <div className="subscription-stat-mini-card active-sub">
            <span className="subscription-mini-label">活跃订阅</span>
            <strong className="subscription-mini-value">{stats.activeCount} <span>个</span></strong>
          </div>
          <div className="subscription-stat-mini-card upcoming-sub">
            <span className="subscription-mini-label">即将续费 (30天内)</span>
            <strong className="subscription-mini-value">{stats.upcomingCount} <span>个</span></strong>
          </div>
          <div className="subscription-stat-mini-card">
            <span className="subscription-mini-label">自动续费</span>
            <strong className="subscription-mini-value">{stats.autoRenewCount} <span>个</span></strong>
          </div>
          <div className="subscription-stat-mini-card">
            <span className="subscription-mini-label">已停用服务</span>
            <strong className="subscription-mini-value">{stats.retiredCount} <span>个</span></strong>
          </div>
        </div>
      </div>

      {/* Capsule Filter Toolbar */}
      <div className="toolbar">
        <input 
          className="input" 
          placeholder="搜索订阅名称" 
          value={filters.search} 
          onChange={(event) => setFilters({ ...filters, search: event.target.value })} 
        />
        
        <select 
          className="select" 
          value={filters.status} 
          onChange={(event) => setFilters({ ...filters, status: event.target.value })}
        >
          <option value="">全部状态</option>
          <option value="ACTIVE">订阅中</option>
          <option value="UPCOMING">即将续费</option>
          <option value="EXPIRED">已过期</option>
          <option value="RETIRED">已停用</option>
        </select>
        
        <select 
          className="select" 
          value={filters.billingCycle} 
          onChange={(event) => setFilters({ ...filters, billingCycle: event.target.value })}
        >
          <option value="">全部周期</option>
          <option value="MONTHLY">每月</option>
          <option value="QUARTERLY">每季度</option>
          <option value="HALF_YEARLY">每半年</option>
          <option value="YEARLY">每年</option>
          <option value="ONE_TIME">一次性买断</option>
          <option value="CUSTOM">自定义周期</option>
        </select>
        
        <select 
          className="select" 
          value={filters.autoRenew} 
          onChange={(event) => setFilters({ ...filters, autoRenew: event.target.value })}
        >
          <option value="">续费模式</option>
          <option value="true">自动续费</option>
          <option value="false">手动续费</option>
        </select>
        
        <select 
          className="select" 
          value={filters.tagId} 
          onChange={(event) => setFilters({ ...filters, tagId: event.target.value })}
        >
          <option value="">全部标签</option>
          {meta.tags.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select>
        
        {/* Segmented Control View Switcher */}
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

      {view === "card" ? (
        <div className="asset-grid">
          {filteredAssets.map((asset) => {
            const isBuyout = asset.billingCycle === "ONE_TIME";
            const subProgress = getSubscriptionProgress(asset);
            
            // Calculate remaining days for renewal
            let remainingDaysText = "";
            let isUrgent = false;
            
            if (!isBuyout && asset.nextRenewalDate) {
              const renewal = new Date(asset.nextRenewalDate);
              renewal.setHours(0, 0, 0, 0);
              const diffTime = renewal.getTime() - today.getTime();
              const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
              
              if (asset.status === "ACTIVE") {
                if (diffDays > 0) {
                  remainingDaysText = `还剩 ${diffDays} 天续费`;
                  if (diffDays <= 3) isUrgent = true;
                } else if (diffDays === 0) {
                  remainingDaysText = "今天扣费";
                  isUrgent = true;
                } else {
                  remainingDaysText = `已过期 ${Math.abs(diffDays)} 天`;
                  isUrgent = true;
                }
              }
            }

            const estimatedAnnual = asset.price * (asset.billingCycle === "MONTHLY" ? 12 : asset.billingCycle === "QUARTERLY" ? 4 : asset.billingCycle === "HALF_YEARLY" ? 2 : 1);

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
                {/* 第一行：左上角小头像，右上角状态胶囊 */}
                <div className="asset-card-header-row">
                  <div className={`asset-card-thumbnail-box ${!asset.coverImage ? "no-cover" : ""}`}>
                    <Link href={`/assets/${asset.id}`}>
                      <AssetCover src={asset.coverImage} name={asset.name} categoryName="软件服务" />
                    </Link>
                  </div>
                  
                  <div className="asset-card-top-right" onClick={(e) => e.stopPropagation()}>
                    <span className={`status-badge-capsule ${asset.status.toLowerCase()}`}>
                      <span className="status-dot"></span>
                      {isBuyout ? (asset.status === "ACTIVE" ? "使用中" : "已停用") : (asset.status === "ACTIVE" ? "订阅中" : "已停用")}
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
                    <button 
                      className="asset-dropdown-item" 
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditing(asset); setOpen(true); setActiveMenuAssetId(null); }}
                    >
                      <Icon name="pencil" size={13} />
                      <span>编辑订阅</span>
                    </button>
                    <button 
                      className="asset-dropdown-item" 
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleStatus(asset); setActiveMenuAssetId(null); }}
                    >
                      <Icon name={asset.status === "ACTIVE" ? "pause" : "play"} size={13} />
                      <span>{asset.status === "ACTIVE" ? "停用该服务" : "重新订阅服务"}</span>
                    </button>
                    <button 
                      className="asset-dropdown-item delete" 
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "trash"); setActiveMenuAssetId(null); }}
                    >
                      <Icon name="delete-bin-6" size={13} />
                      <span>移至回收站</span>
                    </button>
                  </div>
                )}

                {/* 订阅内容体 */}
                <div className="asset-card-body">
                  <Link href={`/assets/${asset.id}`}>
                    <h3 className="asset-card-title-new" title={asset.name}>{asset.name}</h3>
                  </Link>
                  
                  <div className="asset-card-meta-row">
                    <span className="asset-card-purchase-info">
                      {isBuyout ? "一次性买断" : (asset.autoRenew ? "自动续费" : "手动续费")}
                      {!isBuyout && ` · 年约 ${currency(estimatedAnnual)}`}
                    </span>
                    <span className="asset-card-location-info" style={{ background: "#f2f8eb", color: "#40752b" }}>
                      软件服务
                    </span>
                  </div>
                  
                  <div className="asset-card-cost-row">
                    <span className="asset-card-cost-value">
                      {currency(asset.price)}
                      <span className="asset-card-cost-unit"> / {cycleLabels[asset.billingCycle ?? ""] ?? "周期"}</span>
                    </span>
                  </div>

                  {/* 续费到期进度条（买断制隐藏） */}
                  {!isBuyout && subProgress && asset.status === "ACTIVE" ? (
                    <div className="asset-card-progress-area">
                      <div className="asset-card-progress-track">
                        <div className="asset-card-progress-bar" style={{ width: `${subProgress.percentage}%`, background: isUrgent ? "var(--danger)" : "#7fa36f" }}></div>
                        <div className="asset-card-progress-pointer" style={{ left: `${subProgress.percentage}%` }}>
                          <span className="pointer-triangle" style={{ borderTopColor: isUrgent ? "var(--danger)" : "#333" }}></span>
                        </div>
                      </div>
                      <div className={`asset-card-progress-label ${isUrgent ? "urgent" : ""}`} style={{ color: isUrgent ? "var(--danger)" : "#8c8c8c", fontWeight: isUrgent ? 500 : 400 }}>
                        {remainingDaysText}
                      </div>
                    </div>
                  ) : (
                    isBuyout && (
                      <div className="asset-card-progress-area" style={{ height: 26, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ fontSize: 12, color: "#8c8c8c" }}>购买于 {dateText(asset.purchaseDate)}</span>
                      </div>
                    )
                  )}

                  {/* 极淡标签 */}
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
            <thead>
              <tr>
                <th>软件/服务</th>
                <th>状态</th>
                <th>周期价格</th>
                <th>计费周期</th>
                <th>下次续费</th>
                <th>续费模式</th>
                <th>标签</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.map((asset) => {
                const isBuyout = asset.billingCycle === "ONE_TIME";
                return (
                  <tr key={asset.id}>
                    <td>
                      <div className="asset-table-title">
                        <Link href={`/assets/${asset.id}`}>
                          <AssetCover src={asset.coverImage} name={asset.name} categoryName="软件服务" size="thumb" />
                        </Link>
                        <span>
                          <Link href={`/assets/${asset.id}`} style={{ fontWeight: 500 }}>{asset.name}</Link>
                          <div className="mono" style={{ fontSize: 11 }}>{asset.assetCode}</div>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={`status-badge ${asset.status === "ACTIVE" ? "active" : "retired"}`}>
                        {isBuyout ? (asset.status === "ACTIVE" ? "使用中" : "已停用") : (asset.status === "ACTIVE" ? "订阅中" : "已停用")}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>{currency(asset.price)}</td>
                    <td>{cycleLabels[asset.billingCycle ?? ""] ?? "-"}</td>
                    <td>{isBuyout ? "一次性买断" : dateText(asset.nextRenewalDate)}</td>
                    <td>{isBuyout ? "无" : (asset.autoRenew ? "自动续费" : "手动续费")}</td>
                    <td>
                      <div className="button-row">
                        {asset.tags.slice(0, 2).map((tag) => (
                          <span className="pill green" key={tag.tag.id} style={{ fontSize: 11, padding: "2px 6px" }}>{tag.tag.name}</span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div className="button-row" style={{ gap: 6 }}>
                        <button 
                          className="btn secondary btn-compact" 
                          onClick={() => toggleStatus(asset)}
                          title={asset.status === "ACTIVE" ? "停用" : "启用"}
                        >
                          <Icon name={asset.status === "ACTIVE" ? "pause" : "play"} size="card" />
                        </button>
                        <button 
                          className="btn secondary btn-compact" 
                          onClick={() => { setEditing(asset); setOpen(true); }}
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

      {filteredAssets.length === 0 && <div className="card empty">没有符合条件的订阅服务记录。</div>}
      
      {open && (
        <SubscriptionDrawer 
          asset={editing} 
          meta={meta} 
          onClose={() => setOpen(false)} 
          onSaved={() => { setOpen(false); load(); }} 
        />
      )}
    </>
  );
}
