"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { currency, dateText } from "@/lib/format";
import { acknowledgeReminderRequest } from "@/lib/reminder-actions";
import { notifyReminderCenterChange, reminderCenterChangeEvent, reminderCenterSyncStorageKey } from "@/lib/reminder-center-state";
import { countInsightItems, dashboardInsightDismissKey, dashboardInsightLabel,
  filterDismissedInsightGroups, groupDashboardInsightItems, isOverdueDashboardInsight,
  type DashboardInsightItem } from "@/lib/dashboard-insight-dismissal";
import type { DashboardRecentItems } from "@/lib/dashboard-recent-items";
import type { ReminderAssetOption, ReminderManagementRecord } from "@/lib/reminder-types";

const ReminderDrawer = dynamic(() => import("@/components/reminder-drawer").then(module => module.ReminderDrawer));
const SubscriptionBillDrawer = dynamic(() => import("@/components/subscription-bill-drawer").then(module => module.SubscriptionBillDrawer));
const storageKey = "seesum-dashboard-overdue-acknowledged";
const dashboardInsightLimit = 4;
const undoWindowMs = 8000;

type Props = DashboardRecentItems & { assets: ReminderAssetOption[] };

function remainingDaysText(item: DashboardInsightItem) {
  if (item.daysRemaining > 0) return `还有 ${item.daysRemaining} 天`;
  if (item.daysRemaining === 0) return "今天";
  if (item.type === "保修逾期" || item.type === "权益已到期") return `已结束 ${Math.abs(item.daysRemaining)} 天`;
  return `日期已过 ${Math.abs(item.daysRemaining)} 天`;
}

function readDismissedKeys() {
  try {
    const stored = window.localStorage.getItem(storageKey);
    const values = stored ? JSON.parse(stored) : [];
    return new Set<string>(Array.isArray(values) ? values.filter((item): item is string => typeof item === "string") : []);
  } catch { return new Set<string>(); }
}

function writeDismissedKeys(keys: Set<string>) {
  try { window.localStorage.setItem(storageKey, JSON.stringify(Array.from(keys))); }
  catch { /* The current page still works when persistent storage is unavailable. */ }
}

function PaymentDrawer({ item, onClose, onSaved }: {
  item: DashboardInsightItem; onClose: () => void; onSaved: (text: string) => void;
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>({ onClose });
  return <div ref={dialogRef}><SubscriptionBillDrawer subscriptionId={item.assetId!} subscriptionName={item.title}
    onClose={onClose} onSaved={onSaved} /></div>;
}

export function DashboardInsightsPanel({ items, nextItem, endedWarranties, assets }: Props) {
  const router = useRouter();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => new Set());
  const [handledIds, setHandledIds] = useState<Set<string>>(() => new Set());
  const [undo, setUndo] = useState<{ key: string; title: string } | null>(null);
  const undoTimer = useRef(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reminderDrawerOpen, setReminderDrawerOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<ReminderManagementRecord | null>(null);
  const [billTarget, setBillTarget] = useState<DashboardInsightItem | null>(null);

  useEffect(() => {
    const syncDismissedKeys = () => setDismissedKeys(readDismissedKeys());
    const refreshReminders = () => router.refresh();
    const handleStorage = (event: StorageEvent) => {
      if (event.key === storageKey) syncDismissedKeys();
      if (event.key === reminderCenterSyncStorageKey) refreshReminders();
    };
    syncDismissedKeys();
    window.addEventListener("storage", handleStorage);
    window.addEventListener(reminderCenterChangeEvent, refreshReminders);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(reminderCenterChangeEvent, refreshReminders);
      window.clearTimeout(undoTimer.current);
    };
  }, [router]);

  useEffect(() => { setHandledIds(new Set()); }, [items]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const groups = useMemo(() => filterDismissedInsightGroups(
    groupDashboardInsightItems(items.filter(item => !item.reminderId || !handledIds.has(item.reminderId))), dismissedKeys
  ), [items, handledIds, dismissedKeys]);
  const visibleItems = groups.flatMap(group => group.items).slice(0, dashboardInsightLimit);
  const visibleGroups = groupDashboardInsightItems(visibleItems);
  const hiddenCount = Math.max(0, countInsightItems(groups) - visibleItems.length);

  function acknowledgeItem(item: DashboardInsightItem) {
    const key = dashboardInsightDismissKey(item);
    const next = new Set(dismissedKeys); next.add(key);
    writeDismissedKeys(next); setDismissedKeys(next);
    setUndo({ key, title: item.title });
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), undoWindowMs);
    headingRef.current?.focus({ preventScroll: true });
  }

  function undoAcknowledge() {
    if (!undo) return;
    const next = new Set(dismissedKeys); next.delete(undo.key);
    writeDismissedKeys(next); setDismissedKeys(next); setUndo(null);
    window.clearTimeout(undoTimer.current);
  }

  async function completeReminder(item: DashboardInsightItem) {
    if (!item.reminderId || busyId) return;
    setBusyId(item.id); setError("");
    const result = await acknowledgeReminderRequest(item.reminderId);
    if (result.success) {
      setHandledIds(previous => new Set(previous).add(item.reminderId!));
      setMessage(`已完成「${item.title}」。`);
      headingRef.current?.focus({ preventScroll: true });
      notifyReminderCenterChange();
    } else setError(result.message);
    setBusyId(null);
  }

  function openReminder(item?: DashboardInsightItem) {
    setEditingReminder(item?.reminderId ? {
      id: item.reminderId, title: item.title, date: item.date, status: "OPEN", assetId: item.assetId,
      asset: item.assetId && item.assetName ? { id: item.assetId, name: item.assetName } : null
    } : null);
    setReminderDrawerOpen(true);
  }

  function savedReminder(text: string) {
    setMessage(text); notifyReminderCenterChange();
  }

  return (
    <>
    <aside className={`insight-panel dashboard-insight-panel dashboard-recent-panel${visibleItems.length ? "" : " is-quiet"}`} aria-labelledby="dashboard-insight-title">
      <h2 id="dashboard-insight-title" ref={headingRef} tabIndex={-1}>近期事项</h2>
      {visibleItems.length === 0 ? <div className="dashboard-recent-empty">
        <p>未来 30 天暂无到期或待办事项。</p>
        {nextItem && <div className="dashboard-recent-next">
          <span className="dashboard-recent-label">下一项</span>
          <Link href={nextItem.href}><strong>{nextItem.title}</strong><Icon name="arrow-right-s" size="tag" /></Link>
          <span>{dateText(nextItem.date)} · {dashboardInsightLabel(nextItem)}</span>
          <span className="dashboard-recent-countdown">{remainingDaysText(nextItem)}</span>
        </div>}
      </div> : visibleGroups.map(group => <section className="dashboard-recent-group" key={group.title} aria-label={group.title}>
        <h3><Icon name={group.icon} size="tag" />{group.title}</h3>
        <div className="dashboard-recent-list">
          {group.items.map(item => <article className="dashboard-recent-item" key={item.id}>
            <Link className="dashboard-recent-item-link" href={item.href} aria-label={`查看「${item.title}」详情`}>
              <strong>{item.title}</strong><Icon name="arrow-right-s" size="tag" />
            </Link>
            <div className="dashboard-recent-meta"><span>{dateText(item.date)}</span><span>{remainingDaysText(item)}</span></div>
            <div className="dashboard-recent-kind">{dashboardInsightLabel(item)}
              {item.type.includes("续费") && <span> · {item.amount === undefined ? "金额待确认" : currency(item.amount)}</span>}
              {item.type === "用户提醒" && item.assetName && <span> · {item.assetName}</span>}
            </div>
            <div className="dashboard-recent-item-actions">
              {item.reminderId ? <>
                <button type="button" disabled={busyId !== null} onClick={() => completeReminder(item)} aria-label={`完成「${item.title}」`}>{busyId === item.id ? "处理中…" : "完成"}</button>
                <button type="button" disabled={busyId !== null} onClick={() => openReminder(item)} aria-label={`修改「${item.title}」提醒日期`}>改期</button>
              </> : <>
                {item.type.includes("续费") && item.assetId && <button type="button" onClick={() => setBillTarget(item)} aria-label={`记录「${item.title}」付款`}>记录付款</button>}
                {isOverdueDashboardInsight(item) && <button type="button" onClick={() => acknowledgeItem(item)} aria-label={`已知悉「${item.title}」`}>知道了</button>}
              </>}
            </div>
          </article>)}
        </div>
      </section>)}
      {hiddenCount > 0 && <Link className="insight-more dashboard-recent-more" href="/reminders">还有 {hiddenCount} 条事项<Icon name="arrow-right-s" size="tag" /></Link>}
      {endedWarranties.length > 0 && <details className="dashboard-recent-history">
        <summary>已结束保修 <span>{endedWarranties.length} 件</span><Icon name="arrow-down-s" size="tag" /></summary>
        <div className="dashboard-recent-history-list">
          {endedWarranties.map(item => <Link href={item.href} key={item.id}>
            <strong>{item.title}</strong><span>{dateText(item.date)} 结束</span>
          </Link>)}
        </div>
      </details>}
      <div className="dashboard-recent-footer">
        <button type="button" className="insight-more" onClick={() => openReminder()}><Icon name="add" size="tag" />添加提醒</button>
        <Link className="insight-more" href="/reminders">全部事项<Icon name="arrow-right-s" size="tag" /></Link>
      </div>
      {error && <p className="dashboard-recent-feedback error" role="alert">{error}</p>}
      {message && <p className="dashboard-recent-feedback" role="status">{message}</p>}
      {undo && <div className="dashboard-recent-feedback" role="status">已知悉「{undo.title}」<button type="button" className="insight-more" onClick={undoAcknowledge}>撤销</button></div>}
    </aside>
    {reminderDrawerOpen && createPortal(<ReminderDrawer reminder={editingReminder} assets={assets}
      onClose={() => setReminderDrawerOpen(false)} onSaved={savedReminder} />, document.body)}
    {billTarget?.assetId && createPortal(<PaymentDrawer item={billTarget}
      onClose={() => { setBillTarget(null); headingRef.current?.focus({ preventScroll: true }); }}
      onSaved={text => { setMessage(text); notifyReminderCenterChange(); }} />, document.body)}
    </>
  );
}
