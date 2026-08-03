"use client";

import { type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { AssetCover } from "@/components/asset-cover";
import { AttachmentDeleteButton } from "@/components/attachment-delete-button";
import { SubscriptionBillDrawer } from "@/components/subscription-bill-drawer";
import { SubscriptionDrawer } from "@/components/subscription-drawer";
import { useSubscriptionDetailActions } from "@/components/use-subscription-detail-actions";
import { billingCycleLabel, currency, dateText } from "@/lib/format";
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
    deleteBill,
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
  const isExpired = subscription.status === "expired";
  const nextRenewalDateText = subscription.nextRenewalDate ? dateText(subscription.nextRenewalDate) : null;
  const daysRemaining = subscription.metrics.daysUntilRenewal;

  const showRenewalHint = !isLifetime && !isExpired && nextRenewalDateText;

  // Find reminder configuration
  const renewalReminder = asset.reminders?.find((r) => r.type === "SUBSCRIPTION_RENEWAL");
  const renewalReminderText = renewalReminder ? `已开启 (提前 ${daysBetween(renewalReminder.date, subscription.nextRenewalDate) ?? 0} 天提醒)` : "未设置提醒";
  const subscriptionInfoItems: Array<{ label: string; value: ReactNode }> = [
    { label: "当前状态", value: statusLabelMap[subscription.status] || subscription.status },
    { label: "计费周期", value: billingCycleLabel[subscription.billingCycle] || subscription.billingCycle },
    { label: "续费方式", value: subscription.autoRenew ? "自动续费" : "手动续费" },
    { label: "开始日期", value: subscription.startDate ? dateText(subscription.startDate) : "-" },
    { label: "下次续费日期", value: nextRenewalDateText || "-" },
    { label: "下次扣费金额", value: currency(subscription.price) },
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
          <button className="btn" onClick={openNewBillDrawer} type="button">
            <Icon name="add" size="card" />
            记录扣费
          </button>
          <button className="btn secondary" onClick={() => setEditingSub(true)} type="button">
            <Icon name="pencil" size="card" />
            编辑订阅
          </button>
          <div ref={moreMenuRef} style={{ position: "relative" }}>
            <button className="btn secondary" onClick={() => setMoreMenuOpen(!moreMenuOpen)} type="button" aria-label="更多操作">
              <Icon name="more" size="card" />
            </button>
             {moreMenuOpen && (
              <div className="asset-dropdown-menu" style={{ top: "42px", right: 0, width: 160 }}>
                <button className="asset-dropdown-item" onClick={() => { setMoreMenuOpen(false); setEditingSub(true); }} type="button">
                  <Icon name="notification-badge" size="card" />
                  管理续费提醒
                </button>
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
      <div className="asset-metrics-grid refined-metrics-grid subscription-refined-metrics" style={{ marginTop: 18, marginBottom: 24 }}>
        <div className="card metric-card subscription-metric-card refined-metric-card featured">
          <div className="refined-metric-label"><span><Icon name="repeat-2" size="tag" /></span><div className="metric-label">周期费用</div></div>
          <div className="subscription-metric-value-row">
            <div className="metric-value">{currency(subscription.price)}</div>
            <span>{billingCycleLabel[subscription.billingCycle] || subscription.billingCycle}</span>
          </div>
          {!isLifetime && subscription.billingCycle !== "MONTHLY" && subscription.metrics.monthlyEquivalent !== null && (
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
              月化成本 {currency(subscription.metrics.monthlyEquivalent)} / 月
            </p>
          )}
        </div>

        <div className="card metric-card subscription-metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="funds" size="tag" /></span><div className="metric-label">年化成本</div></div>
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
          <div className="refined-metric-label"><span><Icon name="timer-flash" size="tag" /></span><div className="metric-label">日化成本</div></div>
          <div className="metric-value">
            {subscription.metrics.dailyEquivalent !== null ? currency(subscription.metrics.dailyEquivalent) : "-"}
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
            {isLifetime ? "按累计投入与已使用天数计算" : "按当前周期成本折算"}
          </p>
        </div>

        <div className="card metric-card subscription-metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="wallet-3" size="tag" /></span><div className="metric-label">累计已付</div></div>
          <div className="metric-value">{currency(subscription.metrics.totalSpent)}</div>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--weak)" }}>
            共计 {subscription.bills.length} 笔扣费记录
          </p>
        </div>

        <div className="card metric-card subscription-metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="calendar-check" size="tag" /></span><div className="metric-label">已使用天数</div></div>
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
        <nav className="asset-detail-tab-list" aria-label="订阅详情">
          <button className={`asset-detail-tab ${activeTab === "overview" ? "active" : ""}`} onClick={() => setActiveTab("overview")} type="button">
            <Icon name="file-list-3" size="tag" />概览
          </button>
          <button className={`asset-detail-tab ${activeTab === "bills" ? "active" : ""}`} onClick={() => setActiveTab("bills")} type="button">
            <Icon name="bill" size="tag" />账单记录 ({subscription.bills.length})
          </button>
          <button className={`asset-detail-tab ${activeTab === "docs" ? "active" : ""}`} onClick={() => setActiveTab("docs")} type="button">
            <Icon name="attachment-2" size="tag" />凭证与备注
          </button>
        </nav>
      </div>

      {/* Tab Panels */}
      {activeTab === "overview" && (
        <div className="asset-overview-layout subscription-overview-layout refined-overview-layout refined-subscription-overview">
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
              {missingSubscriptionInfoLabels.length > 0 && (
                <div className="detail-missing-info">
                  <Icon name="information-2" size="tag" />
                  <span>还有 {missingSubscriptionInfoLabels.length} 项资料待完善：{missingSubscriptionInfoLabels.join("、")}</span>
                </div>
              )}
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
                      管理订阅账户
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
        <section className="card asset-detail-section">
          <div className="asset-section-head">
            <div>
              <span className="eyebrow">扣费时间线</span>
              <h2>账单记录</h2>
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
                    <button className="record-icon-btn" onClick={() => openEditBillDrawer(bill)} type="button">编辑</button>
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
        <div className="confirm-dialog-backdrop" onMouseDown={() => setDeleteOpen(false)}>
          <section className="confirm-dialog" onMouseDown={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="确认删除">
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">移至回收站</span>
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

