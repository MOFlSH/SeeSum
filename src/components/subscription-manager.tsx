"use client";

import { SlidingPills } from "@/components/sliding-pills";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { Skeleton } from "@/components/skeleton";
import { billingCycleLabel, currency, dateText } from "@/lib/format";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { estimateSubscriptionCosts, subscriptionCycleDays } from "@/lib/subscription-cost";
import { isRecurringSubscriptionActive, hasRenewalPlan, renewalModeOf, renewalModeLabels, subscriptionStatusLabel, nextSubscriptionPayment } from "@/lib/subscription-state";
import { useContextMenu } from "@/lib/use-context-menu";
import type { Asset, Category, Location, Tag } from "@/lib/types";

const SubscriptionDrawer = dynamic(() => import("@/components/subscription-drawer").then((mod) => mod.SubscriptionDrawer), { loading: () => null });

function getSubscriptionProgress(asset: Asset) {
  if (asset.billingCycle === "ONE_TIME" || !asset.serviceExpiresAt || !asset.purchaseDate) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const renewal = new Date(asset.serviceExpiresAt!);
  renewal.setHours(0, 0, 0, 0);

  const latest = asset.subscriptionBills?.[0];
  const cycleDays = subscriptionCycleDays({ ...asset, purchaseDate: latest?.periodStart ?? asset.purchaseDate, nextRenewalDate: latest?.periodEnd ?? asset.serviceExpiresAt }) ?? 30;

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
  const [overview, setOverview] = useState<{ metrics: Record<string, number>; quality: { code: string; count: number; message: string }[] } | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const listVersion = useRef(0);
  const overviewVersion = useRef(0);
  const [metaError, setMetaError] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[]; locations: Location[] }>({ categories: [], tags: [], locations: [] });
  const [view, setView] = useState<"card" | "list">("card");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState({ search: "", status: "", billingCycle: "", autoRenew: "", tagId: "" });
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const toastTimer = useRef(0);
  const contextMenu = useContextMenu();

  useEffect(() => () => { window.clearTimeout(toastTimer.current); listVersion.current++; overviewVersion.current++; }, []);

  function showToast(message: string, undo?: () => void) {
    setToast({ message, undo });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), undo ? 8000 : 2600);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // URL 只负责首屏初始化，不覆盖后续用户操作
    setFilters((current) => ({
      ...current,
      status: params.get("status") ?? current.status,
      billingCycle: params.get("billingCycle") ?? current.billingCycle,
      autoRenew: params.get("autoRenew") ?? current.autoRenew,
      tagId: params.get("tagId") ?? current.tagId,
      search: params.get("search") ?? current.search
    }));
    if (params.get("new") === "1") {
      setEditing(null);
      setOpen(true);
      params.delete("new");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(filters.search), 220);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  async function loadAssets(signal?: AbortSignal) {
    const version = ++listVersion.current;
    setLoadError(null);
    try {
      const query = new URLSearchParams({ subscription: "true", search: debouncedSearch, tagId: filters.tagId });
      const res = await fetch(`/api/assets?${query}`, { signal });
      if (!res.ok) throw new Error("订阅列表加载失败");
      const nextAssets = await res.json();
      if (!Array.isArray(nextAssets)) throw new Error("订阅列表格式无效");
      if (signal?.aborted || version !== listVersion.current) return;
      setAssets(nextAssets);
    } catch (error) {
      if (isAbortError(error, signal) || version !== listVersion.current) return;
      setLoadError("订阅列表暂时无法加载，请重试。");
    } finally { if (!signal?.aborted && version === listVersion.current) setLoading(false); }
  }

  async function loadOverview(signal?: AbortSignal) {
    const version = ++overviewVersion.current;
    setOverviewError(null);
    try {
      const res = await fetch("/api/subscriptions/summary", { signal });
      if (!res.ok) throw new Error("订阅汇总加载失败");
      const next = await res.json();
      if (!next.metrics || !Array.isArray(next.quality)) throw new Error("订阅汇总格式无效");
      if (!signal?.aborted && version === overviewVersion.current) setOverview(next);
    } catch (error) {
      if (isAbortError(error, signal) || version !== overviewVersion.current) return;
      setOverview(null);
      setOverviewError("订阅汇总暂时无法更新，请重试。");
    }
  }

  const listLoader = useRef(loadAssets);
  const overviewLoader = useRef(loadOverview);
  listLoader.current = loadAssets;
  overviewLoader.current = loadOverview;
  async function refresh() { await Promise.all([listLoader.current(), overviewLoader.current()]); }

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
    void loadAssets(controller.signal);
    return () => {
      abortRequest(controller); listVersion.current++;
    };
  }, [debouncedSearch, filters.tagId]);

  useEffect(() => {
    const controller = new AbortController();
    void loadOverview(controller.signal);
    return () => { abortRequest(controller); overviewVersion.current++; };
  }, []);

  // Dynamic statistics calculations
  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let activeCount = 0;
    let upcomingCount = 0;
    let autoRenewCount = 0;
    let retiredCount = 0;

    assets.forEach(asset => {
      if (isRecurringSubscriptionActive(asset)) {
        if (asset.billingCycle !== "ONE_TIME") {
          activeCount++;

          if (hasRenewalPlan(asset) && renewalModeOf(asset) === "auto") {
            autoRenewCount++;
          }

          // Upcoming in next 30 days check
          const payment = nextSubscriptionPayment(asset);
          if (hasRenewalPlan(asset) && payment.date) {
            const renewal = new Date(payment.date);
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
      monthlySpend: overview?.metrics["monthly-estimate"] ?? null,
      annualSpend: overview?.metrics["annual-estimate"] ?? null,
      activeCount,
      upcomingCount,
      autoRenewCount,
      retiredCount
    };
  }, [assets, overview]);

  // Client-side filtering
  const filteredAssets = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return assets.filter(asset => {
      // Status filter
      if (filters.status) {
        if (filters.status === "ACTIVE") {
          if (!isRecurringSubscriptionActive(asset)) return false;
        } else if (filters.status === "RETIRED") {
          if (asset.status !== "RETIRED") return false;
        } else if (filters.status === "UPCOMING") {
          const payment = nextSubscriptionPayment(asset);
          if (!hasRenewalPlan(asset) || !payment.date) return false;
          const diffTime = new Date(payment.date).getTime() - today.getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          if (diffDays < 0 || diffDays > 30) return false;
        } else if (filters.status === "EXPIRED") {
          const payment = nextSubscriptionPayment(asset);
          if (!hasRenewalPlan(asset) || !payment.date) return false;
          const diffTime = new Date(payment.date).getTime() - today.getTime();
          if (diffTime >= 0) return false;
        }
      }

      // Billing Cycle filter
      if (filters.billingCycle && asset.billingCycle !== filters.billingCycle) return false;

      // Auto Renew filter
      if (filters.autoRenew) {
        const auto = filters.autoRenew === "true";
        if (asset.billingCycle === "ONE_TIME") return false;
        if (auto ? !hasRenewalPlan(asset) || renewalModeOf(asset) !== "auto" : renewalModeOf(asset) === "auto") return false;
      }

      return true;
    });
  }, [assets, filters]);

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.billingCycle || filters.autoRenew || filters.tagId
  );
  function clearFilters() {
    setFilters({ search: "", status: "", billingCycle: "", autoRenew: "", tagId: "" });
  }

  async function toggleStatus(asset: Asset) {
    const newStatus = asset.status === "ACTIVE" ? "RETIRED" : "ACTIVE";
    setAssets((items) => items.map((item) => item.id === asset.id ? { ...item, status: newStatus } : item));
    try {
      const response = await fetch(`/api/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "status", status: newStatus })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "状态更新失败，请重试");
      }
      await refresh();
      showToast(`「${asset.name}」已${newStatus === "ACTIVE" ? "恢复订阅" : "停用"}`);
    } catch (error) {
      await refresh();
      showToast(error instanceof Error ? error.message : "状态更新失败，请重试");
    }
  }

  async function patchAsset(asset: Asset, action: string) {
    if (action === "trash") {
      setAssets((items) => items.filter((item) => item.id !== asset.id));
    }
    try {
      const response = await fetch(`/api/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "操作失败，请重试");
      }
      await refresh();
      if (action === "trash") {
        showToast(`「${asset.name}」已移至回收站`, () => { void patchAsset(asset, "restore"); });
      }
    } catch (error) {
      await refresh();
      showToast(error instanceof Error ? error.message : "操作失败，请重试");
    }
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>订阅服务</h1>
          <p>统一管理持续付费的软件、会员与云服务，不计入实物资产总额。</p>
        </div>
        <button className="btn btn-light" onClick={() => { setEditing(null); setOpen(true); }}><Icon name="add" size="card" />新增订阅</button>
      </div>

      <div className="overview-bar-card subscription-overview-bar">
        <div className="overview-bar-main">
          <div className="overview-bar-main-stat">
            <span className="overview-bar-label">当前服务月均折算</span>
            <strong className="overview-bar-number">{overview ? currency(stats.monthlySpend) : "—"}<span className="overview-bar-unit"> / 月</span></strong>
          </div>
          <div className="overview-bar-secondary">
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">本年实际支付</span>
              <strong className="overview-bar-value">{overview ? currency(overview.metrics["year-actual-paid"]) : "—"}</strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">累计已记录付款</span>
              <strong className="overview-bar-value">{overview ? currency(overview.metrics["all-actual-paid"]) : "—"}</strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">未来 30 天预计付款</span>
              <strong className="overview-bar-value">{overview ? overview.metrics["renewals-unknown-amount-count"] > 0 ? `${overview.metrics["renewals-soon-amount"] ? currency(overview.metrics["renewals-soon-amount"]) + " + " : ""}${overview.metrics["renewals-unknown-amount-count"]} 项金额待确认` : currency(overview.metrics["renewals-soon-amount"]) : "—"}</strong>
            </div>
          </div>
        </div>
        <p className="subscription-accounting-note">全部订阅 · 年化折算 {overview ? currency(stats.annualSpend) : "—"}，不代表未来扣费。{overview?.quality.find(q => q.code === "no-paid-bill")?.message}</p>
        <div className="overview-bar-status" role="group" aria-label="订阅状态筛选">
          {([
            { key: "status", value: "ACTIVE", label: "活跃订阅", count: stats.activeCount, dot: "active" },
            { key: "status", value: "UPCOMING", label: "即将续费", count: stats.upcomingCount, dot: "sold" },
            { key: "autoRenew", value: "true", label: "自动续费", count: stats.autoRenewCount, dot: "active" },
            { key: "status", value: "RETIRED", label: "已停用", count: stats.retiredCount, dot: "retired" }
          ] as const).map((item) => {
            const pressed = filters[item.key] === item.value;
            return (
              <button
                key={`${item.key}-${item.value}`}
                type="button"
                className={`overview-bar-status-item ${pressed ? "active" : ""}`}
                aria-pressed={pressed}
                aria-label={`只看${item.label}的订阅，当前 ${item.count} 个`}
                onClick={() => setFilters({ ...filters, [item.key]: pressed ? "" : item.value })}
              >
                <span className={`overview-bar-dot ${item.dot}`}></span>
                <span className="overview-bar-status-text">{item.label} {item.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {overviewError && <div className="form-error-banner" role="alert"><span>{overviewError}</span><button className="btn secondary" type="button" onClick={() => void loadOverview()}>重试汇总</button></div>}
      {metaError && <div className="form-error-banner" role="alert"><span>分类、标签和位置暂时无法加载。</span><button className="btn secondary" type="button" onClick={() => void loadMeta()}>重试</button></div>}
      {loadError && <div className="form-error-banner" role="alert"><span>{loadError}</span><button className="btn secondary" type="button" onClick={() => void loadAssets()}>重试</button></div>}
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
      </div>

      <div className="toolbar-view-row">
        <span className="toolbar-result-count">共 {filteredAssets.length} 条记录</span>
        <SlidingPills className="segmented-control" role="group" aria-label="订阅视图">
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

      {view === "card" ? (
        <div className="asset-grid">
          <h2 className="visually-hidden">订阅列表</h2>
          {filteredAssets.map((asset) => {
            const isBuyout = asset.billingCycle === "ONE_TIME" || asset.subStatus === "lifetime";
            const subProgress = getSubscriptionProgress(asset);

            // Calculate remaining days for renewal
            let remainingDaysText = "";
            let isUrgent = false;

            if (!isBuyout && asset.serviceExpiresAt) {
              const renewal = new Date(asset.serviceExpiresAt!);
              renewal.setHours(0, 0, 0, 0);
              const diffTime = renewal.getTime() - today.getTime();
              const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

              if (asset.status === "ACTIVE") {
                if (diffDays > 0) {
                  remainingDaysText = `权益剩余 ${diffDays} 天`;
                  if (diffDays <= 3) isUrgent = true;
                } else if (diffDays === 0) {
                  remainingDaysText = "权益今天到期";
                  isUrgent = true;
                } else {
                  remainingDaysText = `权益已到期 ${Math.abs(diffDays)} 天`;
                  isUrgent = true;
                }
              }
            }

            const estimatedCosts = estimateSubscriptionCosts(asset);
            const monthlyValue = !isBuyout ? estimatedCosts.monthly : null;

            return (
              <article
                className="card asset-card subscription-card"
                key={asset.id}
                onContextMenu={(e) => contextMenu.onContextMenu(e, asset.id)}
                onTouchStart={(e) => contextMenu.onTouchStart(e, asset.id)}
                onTouchMove={contextMenu.onTouchMove}
                onTouchEnd={contextMenu.onTouchEnd}
                style={{ zIndex: contextMenu.activeId === asset.id ? 100 : undefined }}
              >
                {/* 第一行：左上角小头像，右上角状态胶囊 */}
                <div className="asset-card-header-row">
                  <div className={`asset-card-thumbnail-box ${!asset.coverImage ? "no-cover" : ""}`}>
                    <AssetCover src={asset.coverImage} name={asset.name} categoryName="软件服务" />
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
                      {subscriptionStatusLabel(asset)}
                    </span>
                  </div>
                </div>

                {/* 浮动右键/长按弹出菜单 */}
                {contextMenu.activeId === asset.id && (
                  <div
                    className="asset-dropdown-menu"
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
                      left: contextMenu.position ? `${contextMenu.position.alignRight ? contextMenu.position.x - 176 : contextMenu.position.x}px` : undefined,
                      top: contextMenu.position ? `${contextMenu.position.alignBottom ? contextMenu.position.y - 190 : contextMenu.position.y}px` : undefined,
                      right: "auto",
                      width: "176px",
                      zIndex: 1000
                    }}
                  >
                    <Link href={`/assets/${asset.id}`} onClick={contextMenu.close} className="asset-dropdown-item" role="menuitem" autoFocus>
                      <Icon name="eye" size={13} />
                      <span>查看详情</span>
                    </Link>
                    <button
                      className="asset-dropdown-item" role="menuitem"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditing(asset); setOpen(true); contextMenu.close(); }}
                    >
                      <Icon name="pencil" size={13} />
                      <span>编辑订阅</span>
                    </button>
                    <button
                      className="asset-dropdown-item" role="menuitem"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleStatus(asset); contextMenu.close(); }}
                    >
                      <Icon name={asset.status === "ACTIVE" ? "pause" : "play"} size={13} />
                      <span>{asset.status === "ACTIVE" ? "停用该服务" : "重新订阅服务"}</span>
                    </button>
                    <button
                      className="asset-dropdown-item delete" role="menuitem"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); patchAsset(asset, "trash"); contextMenu.close(); }}
                    >
                      <Icon name="delete-bin-6" size={13} />
                      <span>移至回收站</span>
                    </button>
                  </div>
                )}

                {/* 订阅内容体 */}
                <div className="asset-card-body">
                  <h3 className="asset-card-title-new" title={asset.name}>{asset.name}</h3>

                  <div className="asset-card-meta-row">
                    <span className="asset-card-purchase-info">
                      {isBuyout ? "一次性买断" : renewalModeLabels[renewalModeOf(asset)]}
                      {!isBuyout && estimatedCosts.annual !== null && ` · 年化 ${currency(estimatedCosts.annual)}`}
                      {!isBuyout && ` · 参考金额 ${currency(asset.price)} / ${billingCycleLabel[asset.billingCycle ?? ""] ?? "周期"}`}
                    </span>
                  </div>

                  <div className="asset-card-cost-row">
                    <span className="asset-card-cost-value">
                      {currency(monthlyValue ?? asset.price)}
                      <span className="asset-card-cost-unit">
                        {monthlyValue !== null ? " / 月" : isBuyout ? " / 一次性" : ` / ${billingCycleLabel[asset.billingCycle ?? ""] ?? "周期"}`}
                      </span>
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
                      <div className={`asset-card-progress-label ${isUrgent ? "urgent" : ""}`}>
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
          <h2 className="visually-hidden">订阅列表</h2>
          <table className="table">
            <thead>
              <tr>
                <th>软件/服务</th>
                <th>状态</th>
                <th>参考周期金额</th>
                <th>计费周期</th>
                <th>权益截止</th>
                <th>预计付款</th>
                <th>续费模式</th>
                <th>标签</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.map((asset) => {
                const isBuyout = asset.billingCycle === "ONE_TIME" || asset.subStatus === "lifetime";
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
                        {subscriptionStatusLabel(asset)}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>{currency(asset.price)}</td>
                    <td>{billingCycleLabel[asset.billingCycle ?? ""] ?? "-"}</td>
                    <td>{isBuyout ? "永久权益" : dateText(asset.serviceExpiresAt)}</td>
                    <td>{isBuyout || renewalModeOf(asset) === "stop" ? "无续费安排" : dateText(nextSubscriptionPayment(asset).date)}</td>
                    <td>{isBuyout ? "无" : renewalModeLabels[renewalModeOf(asset)]}</td>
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
      {!loading && !loadError && filteredAssets.length === 0 && (
        <div className="card list-empty-state">
          <span className="list-empty-icon"><Icon name="repeat-2" size={24} /></span>
          <div className="list-empty-copy">
            <strong>{hasActiveFilters ? "没有符合条件的订阅服务" : "还没有订阅服务"}</strong>
            <p>
              {hasActiveFilters
                ? "调整搜索或筛选条件，或者清空筛选重新查看全部订阅。"
                : "先记录一项持续付费的服务，之后可以在这里核对续费与周期支出。"}
            </p>
          </div>
          {hasActiveFilters ? (
            <button className="btn soft" type="button" onClick={clearFilters}>清空筛选</button>
          ) : (
            <button className="btn" type="button" onClick={() => { setEditing(null); setOpen(true); }}>
              <Icon name="add" size="card" />新增订阅
            </button>
          )}
        </div>
      )}

      {open && (
        <SubscriptionDrawer
          asset={editing}
          meta={meta}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); void refresh(); }}
        />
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
