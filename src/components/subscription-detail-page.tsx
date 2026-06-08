"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { AssetCover } from "@/components/asset-cover";
import { AttachmentDeleteButton } from "@/components/attachment-delete-button";
import { SubscriptionBillDrawer } from "@/components/subscription-bill-drawer";
import { SubscriptionDrawer } from "@/components/subscription-drawer";
import { currency, dateText } from "@/lib/format";
import type { Asset, Category, Location, Tag } from "@/lib/types";
import type { SubscriptionDTO, SubscriptionBillDTO } from "@/lib/subscription-service";

type Props = {
  subscription: SubscriptionDTO;
  asset: Asset;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
};

const statusLabelMap: Record<string, string> = {
  trialing: "试用中",
  active: "订阅中",
  paused: "已暂停",
  cancelled: "已取消",
  expired: "已过期",
  lifetime: "永久权益"
};

const cycleLabelMap: Record<string, string> = {
  MONTHLY: "每月",
  QUARTERLY: "每季度",
  HALF_YEARLY: "每半年",
  YEARLY: "每年",
  ONE_TIME: "一次性买断",
  CUSTOM: "自定义周期"
};

const frequencyLabelMap: Record<string, string> = {
  daily: "每天使用",
  weekly: "每周使用",
  monthly: "每月使用",
  rarely: "偶尔使用",
  unused: "闲置 / 未使用"
};

const keepLabelMap: Record<string, string> = {
  keep: "建议保留",
  observe: "观察中",
  cancel: "建议取消"
};

const statusOptions = [
  { value: "paid", label: "已支付" },
  { value: "upcoming", label: "待支付 / 预估" },
  { value: "failed", label: "扣费失败" },
  { value: "refunded", label: "已退款" },
  { value: "skipped", label: "已跳过" }
];

export function SubscriptionDetailPage({ subscription, asset, meta }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const [activeTab, setActiveTab] = useState<"overview" | "bills" | "docs">("overview");
  const [editingSub, setEditingSub] = useState(false);
  const [billDrawerOpen, setBillDrawerOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<SubscriptionBillDTO | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [urlDrawerOpen, setUrlDrawerOpen] = useState(false);
  const [coverUrl, setCoverUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.body.dataset.seesumSection = "subscriptions";
    window.dispatchEvent(new Event("seesum-section-change"));
    return () => {
      if (document.body.dataset.seesumSection === "subscriptions") {
        delete document.body.dataset.seesumSection;
      }
      window.dispatchEvent(new Event("seesum-section-change"));
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setMoreMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2000);
  }

  async function updateStatus(newStatus: string) {
    setMoreMenuOpen(false);
    try {
      const res = await fetch(`/api/subscriptions/${subscription.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: newStatus })
      });
      if (!res.ok) {
        throw new Error("更新状态失败");
      }
      showToast(`状态已更新为：${statusLabelMap[newStatus]}`);
      router.refresh();
    } catch (e: any) {
      showToast(e.message || "更新状态失败");
    }
  }

  async function deleteSubscription() {
    setDeleteOpen(false);
    try {
      const res = await fetch(`/api/subscriptions/${subscription.id}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        throw new Error("删除失败");
      }
      showToast("订阅服务已移至回收站");
      router.push("/subscriptions");
      router.refresh();
    } catch (e: any) {
      showToast(e.message || "删除失败");
    }
  }

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      const data = new FormData();
      data.append("assetId", subscription.id);
      data.append("purpose", "attachment");
      data.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: data
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "上传失败");
      }
      showToast("附件上传成功");
      router.refresh();
    } catch (e: any) {
      showToast(e.message || "上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function uploadCover(file: File) {
    if (!file.type.startsWith("image/")) {
      showToast("订阅图标需要上传图片");
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.append("assetId", subscription.id);
      data.append("purpose", "cover");
      data.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: data });
      const result = await res.json();
      if (res.ok) {
        await fetch(`/api/assets/${subscription.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "cover", coverImage: result.thumbnailPath ?? result.originalPath })
        });
        showToast("订阅图标已更新");
        router.refresh();
      } else {
        showToast(result.error ?? "上传失败");
      }
    } catch (e: any) {
      showToast(e.message || "上传失败");
    } finally {
      setBusy(false);
    }
  }

  async function uploadCoverFromUrl(url: string) {
    const nextUrl = url.trim();
    if (!nextUrl) {
      setUrlError("请输入图片 URL。");
      return;
    }
    if (!/^https?:\/\//i.test(nextUrl)) {
      setUrlError("URL 需要以 http:// 或 https:// 开头。");
      return;
    }
    setBusy(true);
    setUrlError("");
    try {
      const data = new FormData();
      data.append("assetId", subscription.id);
      data.append("purpose", "cover");
      data.append("url", nextUrl);
      const res = await fetch("/api/upload", { method: "POST", body: data });
      const cover = await res.json();
      if (res.ok && cover.thumbnailPath) {
        await fetch(`/api/assets/${subscription.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "cover", coverImage: cover.thumbnailPath })
        });
        setUrlDrawerOpen(false);
        setCoverUrl("");
        showToast("URL 图标已更新");
        router.refresh();
      } else {
        setUrlError(cover.error ?? "无法从 URL 上传图标。");
      }
    } catch (e: any) {
      setUrlError(e.message || "无法从 URL 上传图标。");
    } finally {
      setBusy(false);
    }
  }

  async function deleteBill(billId: string) {
    if (!confirm("确认删除这条账单记录？")) return;
    try {
      const res = await fetch(`/api/subscriptions/${subscription.id}/bills/${billId}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        throw new Error("删除失败");
      }
      showToast("账单记录已删除");
      router.refresh();
    } catch (e: any) {
      showToast(e.message || "删除失败");
    }
  }

  // Renewal text evaluation
  const isLifetime = subscription.status === "lifetime";
  const isExpired = subscription.status === "expired";
  const nextRenewalDateText = subscription.nextRenewalDate ? dateText(subscription.nextRenewalDate) : null;
  const daysRemaining = subscription.metrics.daysUntilRenewal;

  const showRenewalHint = !isLifetime && !isExpired && nextRenewalDateText;

  // Find reminder configuration
  const renewalReminder = asset.reminders?.find((r) => r.type === "SUBSCRIPTION_RENEWAL");
  const renewalReminderText = renewalReminder ? `已开启 (提前 ${daysBetween(renewalReminder.date, subscription.nextRenewalDate)} 天提醒)` : "未设置提醒";
  const subscriptionInfoItems: Array<{ label: string; value: ReactNode }> = [
    { label: "当前状态", value: statusLabelMap[subscription.status] || subscription.status },
    { label: "计费周期", value: cycleLabelMap[subscription.billingCycle] || subscription.billingCycle },
    { label: "续费方式", value: subscription.autoRenew ? "自动续费" : "手动续费" },
    { label: "开始日期", value: subscription.startDate ? dateText(subscription.startDate) : "-" },
    { label: "下次续费日期", value: nextRenewalDateText || "-" },
    { label: "下次扣费金额", value: currency(subscription.price) },
    { label: "服务商 / 平台", value: subscription.provider || "-" },
    { label: "续费提醒", value: renewalReminderText }
  ];
  const valueInfoItems: Array<{ label: string; value: ReactNode }> = [
    { label: "使用频率", value: subscription.usageFrequency ? frequencyLabelMap[subscription.usageFrequency] : "-" },
    { label: "保留建议", value: subscription.worthKeeping ? keepLabelMap[subscription.worthKeeping] : "-" },
    {
      label: "综合评分",
      value: subscription.valueRating !== null && subscription.valueRating !== undefined ? (
        <span className="sub-value-rating-stars">
          {Array.from({ length: 5 }, (_, i) => (
            <Icon
              key={i}
              name={i < (subscription.valueRating ?? 0) ? "star-fill" : "star-line"}
              size={14}
            />
          ))}
        </span>
      ) : "-"
    }
  ];

  return (
    <div className="main-area-container">
      {/* Top navigation */}
      <div className="page-head" style={{ marginBottom: 16 }}>
        <div>
          <Link href="/subscriptions" className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
            <Icon name="arrow-left-s" size="tag" />
            返回订阅
          </Link>
          <div className="subscription-hero-main">
            <input ref={coverInputRef} hidden type="file" accept="image/*" onChange={(event) => event.target.files?.[0] && uploadCover(event.target.files[0])} />
            <div
              className="subscription-cover-container"
              onClick={() => coverInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  coverInputRef.current?.click();
                }
              }}
              title="点击上传新图标"
            >
              <AssetCover src={asset.coverImage} name={subscription.name} categoryName="软件服务" size="large" />
              <div className="subscription-cover-edit-badge">
                <Icon name="camera" size={14} />
              </div>
            </div>
            <div className="subscription-hero-copy">
              <h1>{subscription.name}</h1>
              {subscription.description && (
                <p>{subscription.description}</p>
              )}
              <div className="subscription-hero-badges">
                <span className={`sub-status-badge ${subscription.status}`}>
                  <span className="status-dot" style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: subscription.status === "active" ? "var(--status-active)" :
                                subscription.status === "trialing" ? "#faad14" :
                                subscription.status === "lifetime" ? "#1890ff" :
                                subscription.status === "expired" ? "var(--danger)" : "var(--status-retired)"
                  }} />
                  {statusLabelMap[subscription.status] || subscription.status}
                </span>

                <span className="status-badge-capsule">
                  <Icon name="history" size="tag" />
                  {subscription.autoRenew ? "自动续费" : "手动续费"}
                </span>

                {subscription.provider && (
                  <span className="status-badge-capsule">
                    <Icon name="store" size="tag" />
                    {subscription.provider}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Action button panel */}
        <div style={{ display: "flex", gap: 8, alignSelf: "flex-end", position: "relative" }}>
          <button className="btn" onClick={() => { setEditingBill(null); setBillDrawerOpen(true); }} type="button">
            <Icon name="add" size="card" />
            记录扣费
          </button>
          <button className="btn secondary" onClick={() => setEditingSub(true)} type="button">
            <Icon name="pencil" size="card" />
            编辑订阅
          </button>
          <button className="btn secondary" onClick={() => setEditingSub(true)} type="button">
            <Icon name="notification-badge" size="card" />
            管理提醒
          </button>

          <div ref={moreMenuRef} style={{ position: "relative" }}>
            <button className="btn secondary" onClick={() => setMoreMenuOpen(!moreMenuOpen)} type="button" aria-label="更多操作">
              <Icon name="more" size="card" />
            </button>
             {moreMenuOpen && (
              <div className="asset-dropdown-menu" style={{ top: "42px", right: 0, width: 160 }}>
                {subscription.status !== "paused" && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("paused")} type="button">
                    <Icon name="pause" size="card" />
                    暂停订阅
                  </button>
                )}
                {subscription.status === "paused" && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("active")} type="button">
                    <Icon name="play" size="card" />
                    恢复订阅
                  </button>
                )}
                {subscription.status !== "cancelled" && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("cancelled")} type="button">
                    <Icon name="close-circle" size="card" />
                    标记已取消
                  </button>
                )}
                {subscription.status !== "expired" && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("expired")} type="button">
                    <Icon name="error-warning" size="card" />
                    标记已过期
                  </button>
                )}
                <button className="asset-dropdown-item" onClick={() => { setMoreMenuOpen(false); coverInputRef.current?.click(); }} type="button">
                  <Icon name="image-add" size="card" />
                  上传新图标
                </button>
                <button className="asset-dropdown-item" onClick={() => { setMoreMenuOpen(false); setUrlDrawerOpen(true); }} type="button">
                  <Icon name="links" size="card" />
                  设置 URL 图标
                </button>
                <button className="asset-dropdown-item delete" onClick={() => setDeleteOpen(true)} type="button">
                  <Icon name="delete-bin-6" size="card" />
                  物理删除
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Renewal Prompt card */}
      {showRenewalHint && (
        <div className="sub-renew-hint-card">
          <Icon name="time" size="card" />
          <span>
            下次续费：<strong>{nextRenewalDateText}</strong>
            {" · "}
            {daysRemaining !== null && daysRemaining !== undefined ? (
              daysRemaining === 0 ? (
                <span style={{ color: "var(--danger)", fontWeight: 600 }}>今天续费</span>
              ) : daysRemaining < 0 ? (
                <span style={{ color: "var(--danger)", fontWeight: 600 }}>已逾期 {Math.abs(daysRemaining)} 天</span>
              ) : (
                <span>剩余 <strong style={{ color: "var(--forest)" }}>{daysRemaining}</strong> 天</span>
              )
            ) : null}
            {" "}(预计扣费 {currency(subscription.price)}
            {subscription.paymentMethod ? `，付款方式：${subscription.paymentMethod}` : ""})
          </span>
        </div>
      )}

      {/* Metrics Grid */}
      <div className="grid cols-4" style={{ marginTop: 18, marginBottom: 24 }}>
        <div className="card metric-card subscription-metric-card">
          <div className="metric-label">周期费用</div>
          <div className="subscription-metric-value-row">
            <div className="metric-value">{currency(subscription.price)}</div>
            <span>{cycleLabelMap[subscription.billingCycle] || subscription.billingCycle}</span>
          </div>
          {!isLifetime && subscription.billingCycle !== "MONTHLY" && subscription.metrics.monthlyEquivalent !== null && (
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
              月化成本 {currency(subscription.metrics.monthlyEquivalent)} / 月
            </p>
          )}
        </div>

        <div className="card metric-card subscription-metric-card">
          <div className="metric-label">年化成本</div>
          <div className="metric-value">
            {subscription.metrics.annualizedCost !== null ? (
              <>
                {currency(subscription.metrics.annualizedCost)}
                <span style={{ fontSize: 13, fontWeight: 400, color: "var(--muted)", marginLeft: 4 }}>/ 年</span>
              </>
            ) : (
              "-"
            )}
          </div>
          {isLifetime && (
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>一次性买断 / 永久权益</p>
          )}
        </div>

        <div className="card metric-card subscription-metric-card">
          <div className="metric-label">累计已付</div>
          <div className="metric-value">{currency(subscription.metrics.totalSpent)}</div>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
            共计 {subscription.bills.length} 笔扣费记录
          </p>
        </div>

        <div className="card metric-card subscription-metric-card">
          <div className="metric-label">已使用天数</div>
          <div className="metric-value">
            {subscription.metrics.subscribedDays !== null ? `${subscription.metrics.subscribedDays} 天` : "-"}
          </div>
          {subscription.startDate && (
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
              自 {dateText(subscription.startDate)} 起使用
            </p>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="asset-detail-tabs subscription-detail-tabs">
        <nav className="asset-detail-tab-list" aria-label="订阅详情">
          <button className={`asset-detail-tab ${activeTab === "overview" ? "active" : ""}`} onClick={() => setActiveTab("overview")} type="button">
            概览
          </button>
          <button className={`asset-detail-tab ${activeTab === "bills" ? "active" : ""}`} onClick={() => setActiveTab("bills")} type="button">
            账单记录 ({subscription.bills.length})
          </button>
          <button className={`asset-detail-tab ${activeTab === "docs" ? "active" : ""}`} onClick={() => setActiveTab("docs")} type="button">
            凭证与备注
          </button>
        </nav>
      </div>

      {/* Tab Panels */}
      {activeTab === "overview" && (
        <div className="asset-overview-layout subscription-overview-layout">
          <div className="asset-overview-main">
            <section className="card asset-detail-section">
              <div className="asset-section-head">
                <div>
                  <span className="eyebrow">Subscription Profile</span>
                  <h2>基础信息</h2>
                </div>
              </div>
              <div className="asset-info-grid">
                {subscriptionInfoItems.map((item) => (
                  <div className="asset-info-item" key={item.label}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
              {subscription.tags.length > 0 && (
                <div className="asset-tag-row">
                  {subscription.tags.map((tag) => (
                    <span
                      key={tag.id}
                      className="pill green"
                      style={{
                        background: `${tag.color}18`,
                        color: tag.color,
                        border: `1px solid ${tag.color}2c`
                      }}
                    >
                      {tag.name}
                    </span>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="asset-overview-side">
            <section className="card asset-detail-section">
              <div className="asset-section-head">
                <div>
                  <span className="eyebrow">Value</span>
                  <h2>使用价值评估</h2>
                </div>
              </div>
              <div className="asset-info-grid compact subscription-side-info-grid">
                {valueInfoItems.map((item) => (
                  <div className="asset-info-item" key={item.label}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </section>

            {(subscription.serviceUrl || subscription.manageUrl) && (
              <section className="card asset-detail-section">
                <div className="asset-section-head">
                  <div>
                    <span className="eyebrow">Links</span>
                    <h2>快捷入口</h2>
                  </div>
                </div>
                <div className="subscription-link-stack">
                  {subscription.serviceUrl && (
                    <a href={subscription.serviceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-light btn-compact">
                      <Icon name="links" size="card" />
                      访问官方网站
                    </a>
                  )}
                  {subscription.manageUrl && (
                    <a href={subscription.manageUrl} target="_blank" rel="noopener noreferrer" className="btn btn-light btn-compact">
                      <Icon name="settings-3" size="card" />
                      管理订阅账户
                    </a>
                  )}
                </div>
              </section>
            )}
          </aside>
        </div>
      )}

      {/* Tab: Bills */}
      {activeTab === "bills" && (
        <section className="card asset-detail-section">
          <div className="asset-section-head">
            <div>
              <span className="eyebrow">Billing Timeline</span>
              <h2>账单记录</h2>
            </div>
            <button className="btn btn-compact secondary" onClick={() => { setEditingBill(null); setBillDrawerOpen(true); }} type="button">
              <Icon name="add" size="card" />
              记录扣费
            </button>
          </div>

          {subscription.bills.length === 0 ? (
            <div className="empty">暂无扣费流水，点击「记录扣费」添加第一笔交易</div>
          ) : (
            <div className="asset-timeline" style={{ display: "block" }}>
              {subscription.bills.map((bill) => (
                <div key={bill.id} className="addon-list-item">
                  <div className="addon-info-left">
                    <strong className="addon-name">{dateText(bill.billDate)}</strong>
                    <div className="addon-meta-text">
                      <span className={`status-badge ${
                        bill.status === "paid" ? "active" :
                        bill.status === "upcoming" ? "retired" :
                        bill.status === "failed" ? "lost" :
                        bill.status === "refunded" ? "sold" : "retired"
                      }`}>
                        {statusOptions.find(o => o.value === bill.status)?.label || bill.status}
                      </span>
                      {(bill.periodStart || bill.periodEnd) && (
                        <span>
                          服务周期：{bill.periodStart ? dateText(bill.periodStart) : "-"} 至 {bill.periodEnd ? dateText(bill.periodEnd) : "-"}
                        </span>
                      )}
                      {bill.paymentMethod && <span>{bill.paymentMethod}</span>}
                    </div>
                    {bill.note && <p className="addon-description">{bill.note}</p>}
                  </div>

                  <div className="addon-cost-right">
                    <div className="addon-amount">{currency(bill.amount)}</div>
                  </div>
                  <div className="addon-actions">
                    <button className="record-icon-btn" onClick={() => { setEditingBill(bill); setBillDrawerOpen(true); }} type="button">编辑</button>
                    <button className="record-icon-btn danger" onClick={() => deleteBill(bill.id)} type="button">删除</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab: Documents / Notes */}
      {activeTab === "docs" && (
        <div className="asset-tab-stack">
          {/* Notes Card */}
          <section className="card asset-detail-section">
            <div className="asset-section-head">
              <div>
                <span className="eyebrow">Notes</span>
                <h2>备注</h2>
              </div>
            </div>
            <div className="asset-notes">
              {asset.notes ? asset.notes : <span className="muted">暂无备注。可在编辑订阅中补充账号、授权码、使用规则或其他说明。</span>}
            </div>
          </section>

          {/* Attachments Card */}
          <section className="card asset-detail-section">
            <div className="asset-section-head">
              <div>
                <span className="eyebrow">Files</span>
                <h2>附件与凭证</h2>
              </div>
              <div>
                <input ref={fileInputRef} hidden type="file" onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0])} />
                <button className="btn btn-compact secondary" disabled={uploading} onClick={() => fileInputRef.current?.click()} type="button">
                  <Icon name="upload-cloud-2" size="card" />
                  {uploading ? "上传中..." : "上传附件"}
                </button>
              </div>
            </div>

            <div className="asset-attachment-grid">
              {asset.attachments.map((item) => (
                <article className="asset-attachment-card" key={item.id}>
                  <a className="asset-attachment-preview" href={item.filePath} target="_blank" rel="noopener noreferrer">
                    <div>
                      {item.fileType.startsWith("image/") ? (
                        <img src={item.filePath} alt={item.fileName} />
                      ) : (
                        <Icon name="file-3" size={28} />
                      )}
                    </div>
                    <strong>{item.fileName}</strong>
                    <span>{Math.round(item.fileSize / 1024)} KB</span>
                  </a>
                  <AttachmentDeleteButton assetId={asset.id} attachmentId={item.id} fileName={item.fileName} />
                </article>
              ))}
              {asset.attachments.length === 0 && <div className="empty" style={{ width: "100%", gridColumn: "1 / -1" }}>暂无附件凭证</div>}
            </div>
          </section>
        </div>
      )}

      {/* Dialog for Edit Subscription */}
      {editingSub && (
        <SubscriptionDrawer
          asset={asset}
          meta={meta}
          onClose={() => setEditingSub(false)}
          onSaved={() => {
            setEditingSub(false);
            router.refresh();
          }}
        />
      )}

      {/* Dialog for Add/Edit Bill */}
      {billDrawerOpen && (
        <SubscriptionBillDrawer
          subscriptionId={subscription.id}
          subscriptionName={subscription.name}
          initialBill={editingBill}
          onClose={() => {
            setBillDrawerOpen(false);
            setEditingBill(null);
          }}
          onSaved={(msg) => {
            showToast(msg);
            router.refresh();
          }}
        />
      )}

      {/* Confirm moving subscription to trash */}
      {deleteOpen && (
        <div className="confirm-dialog-backdrop" onMouseDown={() => setDeleteOpen(false)}>
          <section className="confirm-dialog" onMouseDown={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="确认删除">
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">Move to Trash</span>
              <h2>删除订阅服务？</h2>
              <p>「{subscription.name}」会移至回收站，稍后仍可恢复。相关扣费账单、附件和记录不会立即永久删除。</p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" onClick={() => setDeleteOpen(false)} type="button">取消</button>
              <button className="btn danger" onClick={deleteSubscription} type="button">移至回收站</button>
            </div>
          </section>
        </div>
      )}

      {/* URL Cover Dialog */}
      {urlDrawerOpen && (
        <div className="record-drawer-backdrop">
          <aside className="record-drawer-panel url-cover-drawer" role="dialog" aria-modal="true" aria-label="设置 URL 图标">
            <header className="record-drawer-head">
              <div>
                <h2>设置 URL 图标</h2>
                <p>为 {subscription.name} 设置一张网络图片图标</p>
              </div>
              <button className="record-icon-btn" onClick={() => setUrlDrawerOpen(false)} type="button" aria-label="关闭">
                <Icon name="close" size="card" />
              </button>
            </header>
            <form
              className="url-cover-form"
              onSubmit={(event) => {
                event.preventDefault();
                uploadCoverFromUrl(coverUrl);
              }}
            >
              <div className="url-cover-field">
                <label>图片 URL</label>
                <div className="url-cover-input">
                  <Icon name="links" size="card" />
                  <input
                    autoFocus
                    placeholder="https://example.com/cover.jpg"
                    value={coverUrl}
                    onChange={(event) => {
                      setCoverUrl(event.target.value);
                      if (urlError) setUrlError("");
                    }}
                  />
                </div>
                {urlError && <span className="record-error">{urlError}</span>}
              </div>
              <div className="url-cover-hint">
                <Icon name="image" size="card" />
                <div>
                  <strong>建议使用清晰的 JPG、PNG 或 WebP 图片</strong>
                  <span>保存后会下载图片并更新订阅图标，不会写入附件列表。</span>
                </div>
              </div>
            </form>
            <footer className="record-drawer-footer">
              <button className="btn secondary" onClick={() => setUrlDrawerOpen(false)} type="button">取消</button>
              <button className="btn" disabled={busy} onClick={() => uploadCoverFromUrl(coverUrl)} type="button">{busy ? "保存中" : "保存图标"}</button>
            </footer>
          </aside>
        </div>
      )}

      {/* Toast popup */}
      {toast && <div className="asset-toast">{toast}</div>}
    </div>
  );
}

// Helpers for reminder time calculation
function daysBetween(start?: string | Date | null, end?: string | Date | null) {
  if (!start || !end) return 0;
  const from = new Date(start);
  const to = new Date(end);
  const diff = to.getTime() - from.getTime();
  return Math.max(0, Math.round(diff / 86400000));
}
