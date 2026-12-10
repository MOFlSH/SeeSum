"use client";

import { SlidingPills } from "@/components/sliding-pills";
import { type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { AssetCover } from "@/components/asset-cover";
import { AttachmentDeleteButton } from "@/components/attachment-delete-button";
import { DetailMissingInfo } from "@/components/detail-missing-info";
import { SubscriptionBillDrawer } from "@/components/subscription-bill-drawer";
import { SubscriptionDrawer } from "@/components/subscription-drawer";
import { useSubscriptionDetailActions } from "@/components/use-subscription-detail-actions";
import { billingCycleLabel, currency, dateText } from "@/lib/format";
import {
  renewalModeLabels,
  nextSubscriptionPayment,
  subscriptionServiceActions,
  subscriptionStatusLabel,
  subscriptionStatusTone
} from "@/lib/subscription-state";
import { daysBetween } from "@/lib/date";
import type { Asset, Category, Location, Tag } from "@/lib/types";
import type { SubscriptionDTO } from "@/lib/subscription-service";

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

const subscriptionSourceLabelMap: Record<string, string> = {
  app_store: "Apple App Store",
  google_play: "Google Play",
  official: "官网自购",
  third_party: "第三方平台",
  bundled: "随设备 / 套餐权益",
  gift: "赠送 / 兑换",
  other: "其他来源"
};

const statusOptions = [
  { value: "paid", label: "已支付" },
  { value: "upcoming", label: "待支付 / 预估" },
  { value: "failed", label: "扣费失败" },
  { value: "refunded", label: "已退款" },
  { value: "skipped", label: "已跳过" }
];

function servicePeriodText(bill: SubscriptionDTO["bills"][number]) {
  if (bill.periodStart && bill.periodEnd) {
    return dateText(bill.periodStart) + " 至 " + dateText(bill.periodEnd);
  }
  if (bill.periodStart) return "自 " + dateText(bill.periodStart) + " 起";
  if (bill.periodEnd) return "截至 " + dateText(bill.periodEnd);
  return "未填写";
}

export function SubscriptionDetailPage({ subscription, asset, meta }: Props) {
  const {
    activeTab,
    setActiveTab,
    editingSub,
    setEditingSub,
    billDrawerOpen,
    editingBill,
    setEditingBill,
    moreMenuOpen,
    setMoreMenuOpen,
    uploading,
    toast,
    deleteOpen,
    setDeleteOpen,
    deletingSubscription,
    billDeleteTarget,
    deletingBill,
    urlDrawerOpen,
    setUrlDrawerOpen,
    coverUrl,
    setCoverUrl,
    urlError,
    busy,
    fileInputRef,
    coverInputRef,
    moreMenuRef,
    showToast,
    updateStatus,
    deleteSubscription,
    uploadFile,
    uploadCover,
    uploadCoverFromUrl,
    requestDeleteBill,
    cancelDeleteBill,
    confirmDeleteBill,
    refresh,
    openNewBillDrawer,
    openEditBillDrawer,
    closeBillDrawer
  } = useSubscriptionDetailActions({
    subscriptionId: subscription.id,
    statusLabels: statusLabelMap
  });

  // Renewal text evaluation
  const isLifetime = subscription.status === "lifetime";
  // 与列表共用同一套有效状态判定：旧记录（资产状态已停用、业务状态为空）也直接提供恢复。
  // 状态标签与语气都与列表共用同一函数：旧记录（业务状态为空、资产状态已停用）显示「已停用」。
  const statusInput = {
    status: subscription.assetStatus,
    subStatus: subscription.subStatus,
    billingCycle: subscription.billingCycle,
    purchaseDate: subscription.startDate
  };
  const currentStatusLabel = subscriptionStatusLabel(statusInput);
  const currentStatusTone = subscriptionStatusTone(statusInput);
  const { canPause: canPauseService, canResume: canResumeService } = subscriptionServiceActions({
    status: subscription.assetStatus,
    subStatus: subscription.status,
    billingCycle: subscription.billingCycle,
    purchaseDate: subscription.startDate
  });
  const isExpired = subscription.status === "expired";
  const payment = nextSubscriptionPayment(subscription, subscription.bills);
  const nextRenewalDateText = payment.date ? dateText(payment.date) : null;
  const daysRemaining = subscription.metrics.daysUntilRenewal;
  const paidBillCount = subscription.bills.filter((bill) => bill.status === "paid").length;

  const showRenewalHint = !isLifetime && !isExpired && subscription.status !== "paused" && subscription.renewalMode !== "stop" && nextRenewalDateText;

  // Find reminder configuration
  const renewalReminder = asset.reminders?.find((r) => r.type === "SUBSCRIPTION_RENEWAL");
  const renewalReminderText = renewalReminder ? `已开启 (提前 ${daysBetween(renewalReminder.date, payment.date) ?? 0} 天提醒)` : "未设置提醒";
  const subscriptionInfoItems: Array<{ label: string; value: ReactNode }> = [
    { label: "当前状态", value: currentStatusLabel },
    { label: "计费周期", value: billingCycleLabel[subscription.billingCycle] || subscription.billingCycle },
    { label: "续费方式", value: renewalModeLabels[subscription.renewalMode] },
    { label: "首次启用日期", value: subscription.startDate ? dateText(subscription.startDate) : "-" },
    { label: "权益截止日期", value: isLifetime ? "永久权益" : subscription.serviceExpiresAt ? `${dateText(subscription.serviceExpiresAt)}（${subscription.serviceExpirySource === "bill" ? "根据账单" : "手工确认"}）` : "未记录" },
    { label: "下次预计付款日期", value: subscription.renewalMode === "stop" ? "不再续费" : nextRenewalDateText || "未确定" },
    { label: "下次续费报价", value: subscription.renewalPrice == null ? "金额待确认" : currency(subscription.renewalPrice) },

    { label: "服务商 / 平台", value: subscription.provider || "-" },
    { label: "订阅来源", value: subscription.subscriptionSource ? subscriptionSourceLabelMap[subscription.subscriptionSource] : "-" },
    { label: "续费提醒", value: renewalReminderText }
  ];
  const filledSubscriptionInfoItems = subscriptionInfoItems.filter((item) => item.value !== "-");
  const missingSubscriptionInfoLabels = subscriptionInfoItems.filter((item) => item.value === "-").map((item) => item.label);

  return (
    <div className="main-area-container">
      {/* Top navigation */}
      <div className="page-head card subscription-detail-hero refined-subscription-hero" style={{ marginBottom: 16 }}>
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
                <span className={`sub-status-badge ${currentStatusTone === "permanent" ? "lifetime" : currentStatusTone === "muted" ? "paused" : currentStatusTone}`}>
                  <span className="status-dot" style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: currentStatusTone === "expired" ? "var(--danger)" :
                                currentStatusTone === "permanent" ? "var(--chart-primary)" :
                                currentStatusTone === "muted" ? "var(--status-retired)" : "var(--status-active)"
                  }} />
                  {currentStatusLabel}
                </span>

                <span className="status-badge-capsule">
                  <Icon name="history" size="tag" />
                  {renewalModeLabels[subscription.renewalMode]}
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
          <button className="btn" onClick={openNewBillDrawer} type="button">
            <Icon name="add" size="card" />
            记录扣费
          </button>
          <button className="btn secondary" onClick={() => setEditingSub(true)} type="button">
            <Icon name="pencil" size="card" />
            编辑订阅
          </button>
          <div ref={moreMenuRef} style={{ position: "relative" }}>
            <button className="btn secondary" onClick={() => setMoreMenuOpen(!moreMenuOpen)} type="button" aria-label="更多操作" aria-expanded={moreMenuOpen} aria-haspopup="menu">
              <Icon name="more" size="card" />
            </button>
             {moreMenuOpen && (
              <div className="asset-dropdown-menu" role="menu" aria-label="更多订阅操作" style={{ top: "42px", right: 0, width: 160 }}>
                <button className="asset-dropdown-item" onClick={() => { setMoreMenuOpen(false); setEditingSub(true); }} role="menuitem" type="button">
                  <Icon name="notification-badge" size="card" />
                  管理续费提醒
                </button>
                {canPauseService && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("paused")} role="menuitem" type="button">
                    <Icon name="pause" size="card" />
                    标记已暂停
                  </button>
                )}
                {canResumeService && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("active")} role="menuitem" type="button">
                    <Icon name="play" size="card" />
                    恢复为订阅中
                  </button>
                )}
                {subscription.renewalMode !== "stop" && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("cancelled")} role="menuitem" type="button">
                    <Icon name="close-circle" size="card" />
                    不再续费
                  </button>
                )}
                {subscription.status !== "expired" && (
                  <button className="asset-dropdown-item" onClick={() => updateStatus("expired")} role="menuitem" type="button">
                    <Icon name="error-warning" size="card" />
                    标记已过期
                  </button>
                )}
                <button className="asset-dropdown-item" onClick={() => { setMoreMenuOpen(false); coverInputRef.current?.click(); }} role="menuitem" type="button">
                  <Icon name="image-add" size="card" />
                  上传新图标
                </button>
                <button className="asset-dropdown-item" onClick={() => { setMoreMenuOpen(false); setUrlDrawerOpen(true); }} role="menuitem" type="button">
                  <Icon name="links" size="card" />
                  设置 URL 图标
                </button>
                <button className="asset-dropdown-item delete" onClick={() => { setMoreMenuOpen(false); setDeleteOpen(true); }} role="menuitem" type="button">
                  <Icon name="delete-bin-6" size="card" />
                  移至回收站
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
            {" "}(预计扣费 {payment.amount == null ? "金额待确认" : currency(payment.amount)}
            {subscription.paymentMethod ? `，付款方式：${subscription.paymentMethod}` : ""})
          </span>
        </div>
      )}

      {/* Metrics Grid */}
      <div className="asset-metrics-grid refined-metrics-grid subscription-refined-metrics" style={{ marginTop: 18, marginBottom: 24 }}>
        <div className="card metric-card subscription-metric-card refined-metric-card featured">
          <div className="refined-metric-label"><span><Icon name="repeat-2" size="tag" /></span><div className="metric-label">参考周期金额</div></div>
          <div className="subscription-metric-value-row">
            <div className="metric-value">{currency(subscription.price)}</div>
            <span>{billingCycleLabel[subscription.billingCycle] || subscription.billingCycle}</span>
          </div>
          {!isLifetime && subscription.billingCycle !== "MONTHLY" && subscription.metrics.monthlyEquivalent !== null && (
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
              月均折算 {currency(subscription.metrics.monthlyEquivalent)} / 月
            </p>
          )}
        </div>

        <div className="card metric-card subscription-metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="funds" size="tag" /></span><div className="metric-label">服务年化折算</div></div>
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

        <div className="card metric-card subscription-metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="timer-flash" size="tag" /></span><div className="metric-label">日化折算（参考）</div></div>
          <div className="metric-value">
            {subscription.metrics.dailyEquivalent !== null ? currency(subscription.metrics.dailyEquivalent) : "-"}
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
            {isLifetime ? "按累计投入与已使用天数计算" : "按当前周期成本折算，不代表未来扣费"}
          </p>
        </div>

        <div className="card metric-card subscription-metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="wallet-3" size="tag" /></span><div className="metric-label">累计已记录付款</div></div>
          <div className="metric-value">{subscription.metrics.hasPaidBills ? currency(subscription.metrics.totalSpent) : "未记录"}</div>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
            {paidBillCount ? `已支付 ${paidBillCount} 笔 · 共 ${subscription.bills.length} 笔记录` : "尚未记录已付款账单"}
          </p>
        </div>

        <div className="card metric-card subscription-metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="calendar-check" size="tag" /></span><div className="metric-label">已使用天数（参考）</div></div>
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
      <div className="asset-detail-tabs subscription-detail-tabs refined-detail-tabs">
        <SlidingPills as="nav" className="asset-detail-tab-list" tone="solid" aria-label="订阅详情" role="tablist">
          <button id="subscription-tab-overview" aria-controls="overview" aria-selected={activeTab === "overview"} className={`asset-detail-tab ${activeTab === "overview" ? "active" : ""}`} onClick={() => setActiveTab("overview")} role="tab" type="button">
            <Icon name="file-list-3" size="tag" />概览
          </button>
          <button id="subscription-tab-bills" aria-controls="bills" aria-selected={activeTab === "bills"} className={`asset-detail-tab ${activeTab === "bills" ? "active" : ""}`} onClick={() => setActiveTab("bills")} role="tab" type="button">
            <Icon name="bill" size="tag" />账单记录 ({subscription.bills.length})
          </button>
          <button id="subscription-tab-docs" aria-controls="docs" aria-selected={activeTab === "docs"} className={`asset-detail-tab ${activeTab === "docs" ? "active" : ""}`} onClick={() => setActiveTab("docs")} role="tab" type="button">
            <Icon name="attachment-2" size="tag" />凭证与备注
          </button>
        </SlidingPills>
      </div>

      {/* Tab Panels */}
      {activeTab === "overview" && (
        <div className="asset-overview-layout subscription-overview-layout refined-overview-layout refined-subscription-overview" id="overview" role="tabpanel" aria-labelledby="subscription-tab-overview" tabIndex={-1}>
          <div className="asset-overview-main">
            <section className="card asset-detail-section">
              <div className="asset-section-head">
                <div>
                  <span className="eyebrow">订阅档案</span>
                  <h2>基础信息</h2>
                </div>
              </div>
              <div className="asset-info-grid">
                {filledSubscriptionInfoItems.map((item) => (
                  <div className="asset-info-item" key={item.label}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
              <DetailMissingInfo labels={missingSubscriptionInfoLabels} onOpen={() => setEditingSub(true)} />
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
            {(subscription.serviceUrl || subscription.manageUrl) && (
              <section className="card asset-detail-section">
                <div className="asset-section-head">
                  <div>
                    <span className="eyebrow">服务入口</span>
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
                      前往服务商管理
                    </a>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>

      )}

      {/* Tab: Bills */}
      {activeTab === "bills" && (
        <section className="card asset-detail-section" id="bills" role="tabpanel" aria-labelledby="subscription-tab-bills" tabIndex={-1}>
          <div className="asset-section-head">
            <div>
              <span className="eyebrow">扣费时间线</span>
              <h2>账单记录</h2>
              <p className="subscription-bill-section-hint">扣费日期记录交易事实；服务期记录权益覆盖范围，未填写时不会根据扣费日期推断。</p>
            </div>
            <button className="btn btn-compact secondary" onClick={openNewBillDrawer} type="button">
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
                    <strong className="addon-name">扣费日期 {dateText(bill.billDate)}</strong>
                    <div className="addon-meta-text">
                      <span className={`status-badge ${
                        bill.status === "paid" ? "active" :
                        bill.status === "upcoming" ? "retired" :
                        bill.status === "failed" ? "lost" :
                        bill.status === "refunded" ? "sold" : "retired"
                      }`}>
                        {statusOptions.find(o => o.value === bill.status)?.label || bill.status}
                      </span>
                      <span>服务期：{servicePeriodText(bill)}</span>
                      {bill.paymentMethod && <span>{bill.paymentMethod}</span>}
                    </div>
                    {bill.note && <p className="addon-description">{bill.note}</p>}
                  </div>

                  <div className="addon-cost-right">
                    <div className="addon-amount">{currency(bill.amount)}</div>
                    <span className="addon-amount-label">{bill.status === "paid" ? "实际已付" : "记录金额"}</span>
                  </div>
                  <div className="addon-actions">
                    <button className="record-icon-btn" onClick={() => openEditBillDrawer(bill)} type="button">编辑</button>
                    <button className="record-icon-btn danger" onClick={() => requestDeleteBill(bill)} type="button">删除</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab: Documents / Notes */}
      {activeTab === "docs" && (
        <div className="asset-tab-stack" id="docs" role="tabpanel" aria-labelledby="subscription-tab-docs" tabIndex={-1}>
          {/* Notes Card */}
          <section className="card asset-detail-section">
            <div className="asset-section-head">
              <div>
                <span className="eyebrow">补充说明</span>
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
                <span className="eyebrow">文件凭证</span>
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
            refresh();
          }}
        />
      )}

      {/* Dialog for Add/Edit Bill */}
      {billDrawerOpen && (
        <SubscriptionBillDrawer
          subscriptionId={subscription.id}
          subscriptionName={subscription.name}
          initialBill={editingBill}
          onClose={closeBillDrawer}
          onSaved={(msg) => {
            showToast(msg);
            refresh();
          }}
        />
      )}

      {/* Confirm moving subscription to trash */}
      {deleteOpen && (
        <div className="confirm-dialog-backdrop" onMouseDown={() => !deletingSubscription && setDeleteOpen(false)}>
          <section className="confirm-dialog" onMouseDown={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="确认移入回收站">
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">移至回收站</span>
              <h2>移至回收站？</h2>
              <p>「{subscription.name}」会移至回收站，稍后仍可恢复。相关扣费账单、附件和记录不会立即永久删除。</p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" disabled={deletingSubscription} onClick={() => setDeleteOpen(false)} type="button">取消</button>
              <button className="btn danger" disabled={deletingSubscription} onClick={deleteSubscription} type="button">{deletingSubscription ? "处理中" : "移至回收站"}</button>
            </div>
          </section>
        </div>
      )}

      {/* Confirm deleting a bill record */}
      {billDeleteTarget && (
        <div className="confirm-dialog-backdrop" onMouseDown={cancelDeleteBill}>
          <section className="confirm-dialog" onMouseDown={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="确认删除账单记录">
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">账单记录</span>
              <h2>删除这条账单？</h2>
              <p>
                扣费日期：<strong>{dateText(billDeleteTarget.billDate)}</strong> · 金额：<strong>{currency(billDeleteTarget.amount)}</strong>。这只会删除 SeeSum 中的记录，不会向服务商退款；删除后相关续费信息可能重新计算。
              </p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" disabled={deletingBill} onClick={cancelDeleteBill} type="button">取消</button>
              <button className="btn danger" disabled={deletingBill} onClick={confirmDeleteBill} type="button">{deletingBill ? "处理中" : "删除账单"}</button>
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
              <button className="record-icon-btn" disabled={busy} onClick={() => setUrlDrawerOpen(false)} type="button" aria-label="关闭">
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
                    onChange={(event) => setCoverUrl(event.target.value)}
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
              <button className="btn secondary" disabled={busy} onClick={() => setUrlDrawerOpen(false)} type="button">取消</button>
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

