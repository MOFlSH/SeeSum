"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { Skeleton } from "@/components/skeleton";
import { currency, dailyCost, dateText, daysBetween } from "@/lib/format";
import { estimateSubscriptionCosts, subscriptionCycleDays } from "@/lib/subscription-cost";
import type { Asset, Category, Location, Tag } from "@/lib/types";

const SubscriptionDrawer = dynamic(() => import("@/components/subscription-drawer").then((mod) => mod.SubscriptionDrawer), { loading: () => null });

function isCurrentRequest(isCurrent?: () => boolean) {
  return isCurrent?.() ?? true;
}

function getSubscriptionProgress(asset: Asset) {
  if (asset.billingCycle === "ONE_TIME" || !asset.nextRenewalDate || !asset.purchaseDate) return null;
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const renewal = new Date(asset.nextRenewalDate);
  renewal.setHours(0, 0, 0, 0);
  
  const cycleDays = subscriptionCycleDays(asset) ?? 30;
  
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
  const [loading, setLoading] = useState(true);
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

  async function load(isCurrent?: () => boolean) {
    try {
      const query = new URLSearchParams({ subscription: "true", search: debouncedSearch, tagId: filters.tagId });
      const assetRes = await fetch(`/api/assets?${query}`);
      if (!isCurrentRequest(isCurrent)) return;
      const nextAssets = await assetRes.json();
      if (!isCurrentRequest(isCurrent)) return;
      setAssets(nextAssets);
      setLoading(false);
    } catch (error) {
      console.error(error);
    }
  }

  async function loadMeta() {
    const metaRes = await fetch("/api/meta");
    setMeta(await metaRes.json());
  }

  useEffect(() => { loadMeta(); }, []);

  useEffect(() => {
    let active = true;
    load(() => active);
    return () => {
      active = false;
    };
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
          const estimatedCosts = estimateSubscriptionCosts(asset);
          monthlySpend += estimatedCosts.monthly ?? 0;
          annualSpend += estimatedCosts.annual ?? 0;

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
    setAssets((items) => items.map((item) => item.id === asset.id ? { ...item, status: newStatus } : item));
    await fetch(`/api/assets/${asset.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "status", status: newStatus })
    });
    await load();
  }

  async function patchAsset(asset: Asset, action: string) {
    if (action === "trash") {
      setAssets((items) => items.filter((item) => item.id !== asset.id));
    }
    await fetch(`/api/assets/${asset.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action })
    });
    await load();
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

      <div className="overview-bar-card subscription-overview-bar">
        <div className="overview-bar-main">
          <div className="overview-bar-main-stat">
            <span className="overview-bar-label">周期性预计支出</span>
            <strong className="overview-bar-number">{currency(stats.monthlySpend)}<span className="overview-bar-unit"> / 月</span></strong>
          </div>
          <div className="overview-bar-secondary">
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">估算年支出</span>
              <strong className="overview-bar-value">{currency(stats.annualSpend)}</strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">订阅数量</span>
              <strong className="overview-bar-value">{assets.length} <span className="overview-bar-unit">个</span></strong>
            </div>
          </div>
        </div>
        <div className="overview-bar-status" role="group" aria-label="订阅状态筛选">
          <div
            className={`overview-bar-status-item ${filters.status === "ACTIVE" ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, status: filters.status === "ACTIVE" ? "" : "ACTIVE" })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilters({ ...filters, status: filters.status === "ACTIVE" ? "" : "ACTIVE" }); } }}
            aria-pressed={filters.status === "ACTIVE"}
          >
            <span className="overview-bar-dot active"></span>
            <span className="overview-bar-status-text">活跃订阅 {stats.activeCount}</span>
          </div>
          <div
            className={`overview-bar-status-item ${filters.status === "UPCOMING" ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, status: filters.status === "UPCOMING" ? "" : "UPCOMING" })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilters({ ...filters, status: filters.status === "UPCOMING" ? "" : "UPCOMING" }); } }}
            aria-pressed={filters.status === "UPCOMING"}
          >
            <span className="overview-bar-dot sold"></span>
            <span className="overview-bar-status-text">即将续费 {stats.upcomingCount}</span>
          </div>
          <div
            className={`overview-bar-status-item ${filters.autoRenew === "true" ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, autoRenew: filters.autoRenew === "true" ? "" : "true" })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilters({ ...filters, autoRenew: filters.autoRenew === "true" ? "" : "true" }); } }}
            aria-pressed={filters.autoRenew === "true"}
          >
            <span className="overview-bar-dot active"></span>
            <span className="overview-bar-status-text">自动续费 {stats.autoRenewCount}</span>
          </div>
          <div
            className={`overview-bar-status-item ${filters.status === "RETIRED" ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, status: filters.status === "RETIRED" ? "" : "RETIRED" })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilters({ ...filters, status: filters.status === "RETIRED" ? "" : "RETIRED" }); } }}
            aria-pressed={filters.status === "RETIRED"}
          >
            <span className="overview-bar-dot retired"></span>
            <span className="overview-bar-status-text">已停用 {stats.retiredCount}</span>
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
          aria-label="搜索订阅"
        />
        
        <CustomSelect
          value={filters.status}
          onChange={(val) => setFilters({ ...filters, status: val })}
          options={[
            { value: "", label: "全部状态" },
            { value: "ACTIVE", label: "订阅中" },
            { value: "UPCOMING", label: "即将续费" },
            { value: "EXPIRED", label: "已过期" },
            { value: "RETIRED", label: "已停用" }
          ]}
        />
        <CustomSelect
          value={filters.billingCycle}
          onChange={(val) => setFilters({ ...filters, billingCycle: val })}
          options={[
            { value: "", label: "全部周期" },
            { value: "MONTHLY", label: "每月" },
            { value: "QUARTERLY", label: "每季度" },
            { value: "HALF_YEARLY", label: "每半年" },
            { value: "YEARLY", label: "每年" },
            { value: "ONE_TIME", label: "一次性买断" },
            { value: "CUSTOM", label: "自定义周期" }
          ]}
        />
        <CustomSelect
          value={filters.autoRenew}
          onChange={(val) => setFilters({ ...filters, autoRenew: val })}
          options={[
            { value: "", label: "续费模式" },
            { value: "true", label: "自动续费" },
            { value: "false", label: "手动续费" }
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

            const estimatedCosts = estimateSubscriptionCosts(asset);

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
                      {!isBuyout && estimatedCosts.annual !== null && ` · 年化 ${currency(estimatedCosts.annual)}`}
                      {!isBuyout && asset.billingCycle === "CUSTOM" && estimatedCosts.monthly !== null && ` · 月化 ${currency(estimatedCosts.monthly)}`}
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
                        <div className="asset-card-progress-bar" style={{ width: `${subProgress.percentage}%`, background: isUrgent ? "var(--danger)" : "var(--chart-primary)" }}></div>
                        <div className="asset-card-progress-pointer" style={{ left: `${subProgress.percentage}%` }}>
                          <span className="pointer-triangle" style={{ borderTopColor: isUrgent ? "var(--danger)" : "var(--body-text)" }}></span>
                        </div>
                      </div>
                      <div className={`asset-card-progress-label ${isUrgent ? "urgent" : ""}`} style={{ color: isUrgent ? "var(--danger)" : "#8c8c8c", fontWeight: isUrgent ? 500 : 400 }}>
                        {remainingDaysText}
                      </div>
                    </div>
                  ) : (
                    isBuyout && (
                      <div className="asset-card-progress-area" style={{ height: 26, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>购买于 {dateText(asset.purchaseDate)}</span>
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
                          aria-label={asset.status === "ACTIVE" ? "停用" : "启用"}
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

      {loading && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 14 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="card" style={{ height: 240 }} />
          ))}
        </div>
      )}
      {!loading && filteredAssets.length === 0 && <div className="card empty">没有符合条件的订阅服务记录。</div>}
      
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
