"use client";

import { SlidingPills } from "@/components/sliding-pills";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { Skeleton } from "@/components/skeleton";
import { billingCycleLabel, currency, dateText, subscriptionSourceLabel } from "@/lib/format";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { estimateSubscriptionCosts, subscriptionCycleDays } from "@/lib/subscription-cost";
import {
  hasRenewalPlan,
  isAutoRenewPlan,
  matchesSubscriptionStatusFilter,
  renewalModeOf,
  subscriptionServiceActions,
  renewalModeLabels,
  subscriptionStatusLabel,
  nextSubscriptionPayment
} from "@/lib/subscription-state";
import { matchesSubscriptionListBaseFilters } from "@/lib/subscription-list-filter";
import { useContextMenu } from "@/lib/use-context-menu";
import type { Asset, Category, Location, Tag } from "@/lib/types";

const SubscriptionDrawer = dynamic(() => import("@/components/subscription-drawer").then((mod) => mod.SubscriptionDrawer), { loading: () => null });

/**
 * 地址栏可以携带、也需要回写的筛选键。
 * 搜索同样通过地址栏恢复，但只在防抖结束后回写，避免逐键改写地址与触发服务端渲染。
 */
const URL_FILTER_KEYS = ["search", "status", "billingCycle", "autoRenew", "tagId", "subscriptionSource", "paymentMethod"] as const;

export type SubscriptionListQuery = Record<(typeof URL_FILTER_KEYS)[number], string>;

type SubscriptionFilters = SubscriptionListQuery;

const emptyFilters: SubscriptionFilters = {
  search: "",
  status: "",
  billingCycle: "",
  autoRenew: "",
  tagId: "",
  subscriptionSource: "",
  paymentMethod: ""
};

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

/** 原样读取地址栏取值：付款方式可能包含空格，裁剪会与数据库中的值对不上。 */
function pickUrlFilters(source: Partial<Record<string, string | null | undefined>>): SubscriptionListQuery {
  const picked = { ...emptyFilters } as SubscriptionListQuery;
  for (const key of URL_FILTER_KEYS) picked[key] = source[key] ?? "";
  return picked;
}

function urlFilterKey(filters: SubscriptionListQuery) {
  return URL_FILTER_KEYS.map((key) => `${key}=${encodeURIComponent(filters[key])}`).join("&");
}

function isBuyout(asset: Asset) {
  return asset.billingCycle === "ONE_TIME" || asset.subStatus === "lifetime";
}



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

export function SubscriptionManager({ initialFilters }: { initialFilters?: Partial<SubscriptionListQuery> } = {}) {
  const router = useRouter();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [overview, setOverview] = useState<{ metrics: Record<string, number>; quality: { code: string; count: number; message: string }[] } | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const listVersion = useRef(0);
  const overviewVersion = useRef(0);
  const [metaError, setMetaError] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[]; locations: Location[]; paymentMethods?: string[] }>({ categories: [], tags: [], locations: [] });
  const [view, setView] = useState<"card" | "list">("card");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState<SubscriptionFilters>(() => pickUrlFilters(initialFilters ?? {}));
  // 初始搜索词也要就位：否则首屏会把地址栏里的 search 立刻回写成空值。
  const [debouncedSearch, setDebouncedSearch] = useState(() => pickUrlFilters(initialFilters ?? {}).search);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const toastTimer = useRef(0);
  const contextMenu = useContextMenu();

  const incomingFilterKey = urlFilterKey(pickUrlFilters(initialFilters ?? {}));
  // 回写使用防抖后的搜索词：地址栏只在停止输入后变化，结果仍实时跟随本地状态。
  const localFilterKey = urlFilterKey({ ...pickUrlFilters(filters), search: debouncedSearch });
  // 记住「地址栏当前代表的筛选」，用于区分外部导航（前进/后退、链接跳转）与本地操作。
  const urlKeyRef = useRef(incomingFilterKey);

  useEffect(() => () => { window.clearTimeout(toastTimer.current); listVersion.current++; overviewVersion.current++; }, []);

  function showToast(message: string, undo?: () => void) {
    setToast({ message, undo });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), undo ? 8000 : 2600);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setEditing(null);
      setOpen(true);
      params.delete("new");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
  }, []);

  // 外部导航（统计图表链接、浏览器前进后退）改变了地址栏：同步回筛选状态。
  useEffect(() => {
    if (incomingFilterKey === urlKeyRef.current) return;
    urlKeyRef.current = incomingFilterKey;
    const incoming = pickUrlFilters(initialFilters ?? {});
    setFilters((current) => ({ ...current, ...incoming }));
    // 外部导航带来的搜索词立即生效，不等待防抖，也不会被回写成空值。
    setDebouncedSearch(incoming.search);
  }, [incomingFilterKey, initialFilters]);

  // 本地筛选变化：写回地址栏，让分享链接、刷新与前进后退都能恢复到同一视图。
  useEffect(() => {
    if (localFilterKey === urlKeyRef.current) return;
    urlKeyRef.current = localFilterKey;
    const params = new URLSearchParams(window.location.search);
    const next = { ...pickUrlFilters(filters), search: debouncedSearch };
    for (const key of URL_FILTER_KEYS) {
      if (next[key]) params.set(key, next[key]);
      else params.delete(key);
    }
    params.delete("new");
    const query = params.toString();
    router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`, { scroll: false });
  }, [localFilterKey, filters, debouncedSearch, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(filters.search), 220);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  async function loadAssets(signal?: AbortSignal) {
    const version = ++listVersion.current;
    setLoadError(null);
    try {
      const query = new URLSearchParams({ subscription: "true", search: debouncedSearch, tagId: filters.tagId });
      if (filters.subscriptionSource) query.set("subscriptionSource", filters.subscriptionSource);
      if (filters.paymentMethod) query.set("paymentMethod", filters.paymentMethod);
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
  }, [debouncedSearch, filters.tagId, filters.subscriptionSource, filters.paymentMethod]);

  useEffect(() => {
    const controller = new AbortController();
    void loadOverview(controller.signal);
    return () => { abortRequest(controller); overviewVersion.current++; };
  }, []);

  /**
   * 本地筛选里除状态以外的条件。搜索、标签、来源、付款方式已由服务端筛选，
   * 这里补上计费周期与续费模式，顶部数量与列表结果都基于同一个集合。
   */
  const countableAssets = useMemo(() => {
    const now = startOfToday();
    return assets.filter((asset) => matchesSubscriptionListBaseFilters(asset, filters, now));
  }, [assets, filters.billingCycle, filters.autoRenew]);

  // Dynamic statistics calculations
  const stats = useMemo(() => {
    const now = startOfToday();
    let activeCount = 0;
    let upcomingCount = 0;
    let autoRenewCount = 0;
    let retiredCount = 0;

    countableAssets.forEach((asset) => {
      // 与筛选用同一个判定函数，保证顶部数量等于点击该项后看到的条数。
      if (matchesSubscriptionStatusFilter(asset, "ACTIVE", now, asset.upcomingBills)) activeCount++;
      if (matchesSubscriptionStatusFilter(asset, "UPCOMING", now, asset.upcomingBills)) upcomingCount++;
      if (matchesSubscriptionStatusFilter(asset, "RETIRED", now, asset.upcomingBills)) retiredCount++;
    });

    // 「自动续费」本身是一个开关：数量按其它条件（周期、状态）计算，
    // 否则点击后得到的条数与标签上的数字对不上。
    assets.forEach((asset) => {
      if (filters.billingCycle && (asset.billingCycle || "UNKNOWN") !== filters.billingCycle) return;
      if (filters.status && !matchesSubscriptionStatusFilter(asset, filters.status, now, asset.upcomingBills)) return;
      if (isAutoRenewPlan(asset, now)) autoRenewCount++;
    });

    return {
      monthlySpend: overview?.metrics["monthly-estimate"] ?? null,
      annualSpend: overview?.metrics["annual-estimate"] ?? null,
      activeCount,
      upcomingCount,
      autoRenewCount,
      retiredCount
    };
  }, [assets, countableAssets, filters.billingCycle, filters.status, overview]);

  // Client-side filtering
  const filteredAssets = useMemo(() => {
    const now = startOfToday();
    return countableAssets.filter((asset) =>
      // 状态筛选：订阅中 / 即将续费 / 付款逾期 / 已过期 / 已停用 / 未开始
      !filters.status || matchesSubscriptionStatusFilter(asset, filters.status, now, asset.upcomingBills)
    );
  }, [countableAssets, filters.status]);

  const paymentMethodOptions = useMemo(() => {
    const values = new Set(meta.paymentMethods ?? []);
    if (filters.paymentMethod && filters.paymentMethod !== "unknown") values.add(filters.paymentMethod);
    return [...values].sort((a, b) => a.localeCompare(b, "zh-CN"));
  }, [meta.paymentMethods, filters.paymentMethod]);

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.billingCycle || filters.autoRenew || filters.tagId
    || filters.subscriptionSource || filters.paymentMethod
  );
  function clearFilters() {
    setFilters({ ...emptyFilters });
  }

  /** 订阅状态与续费安排统一走 SubscriptionService：不生成账单、不延长权益、不猜测付款日期。 */
  async function updateSubscription(asset: Asset, body: Record<string, string>, message: string) {
    try {
      const response = await fetch(`/api/subscriptions/${asset.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "操作失败，请重试");
      }
      await refresh();
      showToast(`「${asset.name}」${message}`);
    } catch (error) {
      await refresh();
      showToast(error instanceof Error ? error.message : "操作失败，请重试");
    }
  }

  const stopRenewal = (asset: Asset) => updateSubscription(asset, { renewalMode: "stop" }, "已停止续费，现有权益与付款记录保留");
  const resumeService = (asset: Asset) => updateSubscription(asset, { status: "active" }, "已恢复为订阅中");
  const pauseService = (asset: Asset) => updateSubscription(asset, { status: "paused" }, "已暂停服务");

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
            { value: "OVERDUE", label: "付款逾期" },
            { value: "EXPIRED", label: "已过期" },
            { value: "RETIRED", label: "已停用" },
            { value: "NOT_STARTED", label: "未开始" }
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
            { value: "CUSTOM", label: "自定义周期" },
            { value: "UNKNOWN", label: "未填写" }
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
          value={filters.subscriptionSource}
          onChange={(val) => setFilters({ ...filters, subscriptionSource: val })}
          options={[
            { value: "", label: "全部来源" },
            ...Object.entries(subscriptionSourceLabel).map(([value, label]) => ({ value, label })),
            { value: "unknown", label: "未填写" }
          ]}
        />
        <CustomSelect
          value={filters.paymentMethod}
          onChange={(val) => setFilters({ ...filters, paymentMethod: val })}
          options={[
            { value: "", label: "全部付款方式" },
            ...paymentMethodOptions.map((value) => ({ value, label: value })),
            { value: "unknown", label: "未填写" }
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
        {hasActiveFilters && (
          <button className="btn secondary btn-compact" type="button" onClick={clearFilters}>
            <Icon name="close" size="tag" />清空筛选
          </button>
        )}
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
            const buyout = isBuyout(asset);
            const { canPause, canResume } = subscriptionServiceActions(asset);
            const subProgress = getSubscriptionProgress(asset);

            // Calculate remaining days for renewal
            let remainingDaysText = "";
            let isUrgent = false;

            if (!buyout && asset.serviceExpiresAt) {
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
            const monthlyValue = !buyout ? estimatedCosts.monthly : null;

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
                    <button
                      className="asset-dropdown-item" role="menuitem"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditing(asset); setOpen(true); contextMenu.close(); }}
                    >
                      <Icon name="pencil" size={13} />
                      <span>编辑订阅</span>
                    </button>
                    {!buyout && hasRenewalPlan(asset) && (
                      <button
                        className="asset-dropdown-item" role="menuitem"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); void stopRenewal(asset); contextMenu.close(); }}
                      >
                        <Icon name="close-circle" size={13} />
                        <span>停止续费</span>
                      </button>
                    )}
                    {canPause && (
                      <button
                        className="asset-dropdown-item" role="menuitem"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); void pauseService(asset); contextMenu.close(); }}
                      >
                        <Icon name="pause" size={13} />
                        <span>{buyout ? "停用服务" : "暂停服务"}</span>
                      </button>
                    )}
                    {canResume && (
                      <button
                        className="asset-dropdown-item" role="menuitem"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); void resumeService(asset); contextMenu.close(); }}
                      >
                        <Icon name="play" size={13} />
                        <span>{buyout ? "恢复使用" : "恢复服务"}</span>
                      </button>
                    )}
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
                      {buyout ? "一次性买断" : renewalModeLabels[renewalModeOf(asset)]}
                      {!buyout && estimatedCosts.annual !== null && ` · 年化 ${currency(estimatedCosts.annual)}`}
                      {!buyout && ` · 参考金额 ${currency(asset.price)} / ${billingCycleLabel[asset.billingCycle ?? ""] ?? "周期"}`}
                    </span>
                  </div>

                  <div className="asset-card-cost-row">
                    <span className="asset-card-cost-value">
                      {currency(monthlyValue ?? asset.price)}
                      <span className="asset-card-cost-unit">
                        {monthlyValue !== null ? " / 月" : buyout ? " / 一次性" : ` / ${billingCycleLabel[asset.billingCycle ?? ""] ?? "周期"}`}
                      </span>
                    </span>
                  </div>

                  {/* 续费到期进度条（买断制隐藏） */}
                  {!buyout && subProgress && asset.status === "ACTIVE" ? (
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
                    buyout && (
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
                const buyout = isBuyout(asset);
                const { canPause, canResume } = subscriptionServiceActions(asset);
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
                    <td>{buyout ? "永久权益" : dateText(asset.serviceExpiresAt)}</td>
                    <td>{buyout || renewalModeOf(asset) === "stop" ? "无续费安排" : dateText(nextSubscriptionPayment(asset).date)}</td>
                    <td>{buyout ? "无" : renewalModeLabels[renewalModeOf(asset)]}</td>
                    <td>
                      <div className="button-row">
                        {asset.tags.slice(0, 2).map((tag) => (
                          <span className="pill green" key={tag.tag.id} style={{ fontSize: 11, padding: "2px 6px" }}>{tag.tag.name}</span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div className="button-row" style={{ gap: 6 }}>
                        {(canPause || canResume) && (
                          <button
                            className="btn secondary btn-compact"
                            onClick={() => void (canResume ? resumeService(asset) : pauseService(asset))}
                            aria-label={canResume ? "恢复服务" : "暂停服务"}
                            title={canResume ? "恢复服务" : "暂停服务"}
                          >
                            <Icon name={canResume ? "play" : "pause"} size="card" />
                          </button>
                        )}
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
