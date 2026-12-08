"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { ReminderDrawer } from "@/components/reminder-drawer";
import { dateText } from "@/lib/format";
import { acknowledgeReminderRequests, summarizeReminderActions } from "@/lib/reminder-actions";
import { dismissReminderCenterItems, reminderCenterStats, type ReminderCenterItem } from "@/lib/reminder-center";
import {
  notifyReminderCenterChange,
  readDismissedReminderKeys,
  reminderCenterChangeEvent,
  reminderCenterSyncStorageKey,
  reminderDismissedStorageKey,
  writeDismissedReminderKeys
} from "@/lib/reminder-center-state";
import type { ReminderAssetOption, ReminderManagementRecord } from "@/lib/reminder-types";

type Props = {
  items: ReminderCenterItem[];
  reminders: ReminderManagementRecord[];
  assets: ReminderAssetOption[];
};

function reminderAssetName(reminder: ReminderManagementRecord) {
  return reminder.asset?.name ?? (reminder.assetId ? "关联资产已删除" : "未关联资产");
}

function reminderStatusLabel(reminder: ReminderManagementRecord) {
  return reminder.status === "DONE" ? "已完成" : "已忽略";
}

export function ReminderCenterList({ items, reminders, assets }: Props) {
  const router = useRouter();
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => new Set());
  const [handledRecordIds, setHandledRecordIds] = useState<Set<string>>(() => new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failedItems, setFailedItems] = useState<ReminderCenterItem[]>([]);
  const [actionMessage, setActionMessage] = useState("");
  const [completedOpen, setCompletedOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<ReminderManagementRecord | null>(null);

  useEffect(() => {
    const syncDismissedKeys = () => setDismissedKeys(readDismissedReminderKeys());
    const handleStorage = (event: StorageEvent) => {
      if (event.key === reminderDismissedStorageKey) syncDismissedKeys();
      if (event.key === reminderCenterSyncStorageKey) {
        syncDismissedKeys();
        router.refresh();
      }
    };

    syncDismissedKeys();
    window.addEventListener(reminderCenterChangeEvent, syncDismissedKeys);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(reminderCenterChangeEvent, syncDismissedKeys);
      window.removeEventListener("storage", handleStorage);
    };
  }, [router]);

  useEffect(() => {
    // router.refresh() 返回新数据后，允许刚刚重新打开的记录再次进入待处理列表。
    setHandledRecordIds(new Set());
  }, [items, reminders]);

  const visibleItems = useMemo(
    () => dismissReminderCenterItems(items, dismissedKeys).filter((item) => !item.recordId || !handledRecordIds.has(item.recordId)),
    [items, dismissedKeys, handledRecordIds]
  );
  const stats = useMemo(() => reminderCenterStats(visibleItems), [visibleItems]);
  const acknowledgeableItems = useMemo(
    () => visibleItems.filter((item) => item.source === "manual" || item.urgency === "overdue"),
    [visibleItems]
  );
  const completedReminders = useMemo(
    () => reminders
      .filter((reminder) => reminder.status !== "OPEN")
      .slice()
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [reminders]
  );

  async function processItems(targetItems: ReminderCenterItem[], actionId: string) {
    if (busyId || targetItems.length === 0) return;
    setBusyId(actionId);
    try {
      const nextDismissedKeys = new Set(dismissedKeys);
      const nextHandledRecordIds = new Set(handledRecordIds);
      const manualItems: ReminderCenterItem[] = [];
      let successCount = 0;

      for (const item of targetItems) {
        if (item.source === "system" && item.urgency === "overdue" && item.dismissKey) {
          nextDismissedKeys.add(item.dismissKey);
          successCount += 1;
        } else if (item.recordId) {
          manualItems.push(item);
        }
      }

      const results = await acknowledgeReminderRequests(manualItems.map((item) => item.recordId!));
      const failed = manualItems.filter((item) => {
        const result = results.find((candidate) => candidate.recordId === item.recordId);
        return !result?.success;
      });
      results.forEach((result) => {
        if (result.success) nextHandledRecordIds.add(result.recordId);
      });
      successCount += manualItems.length - failed.length;

      if (successCount > 0) router.refresh();
      writeDismissedReminderKeys(nextDismissedKeys);
      setDismissedKeys(nextDismissedKeys);
      setHandledRecordIds(nextHandledRecordIds);
      setFailedItems(failed);
      setActionMessage(summarizeReminderActions(successCount, failed.length));
      if (successCount > 0) notifyReminderCenterChange();
    } catch {
      setFailedItems(targetItems.filter((item) => Boolean(item.recordId)));
      setActionMessage("处理提醒时发生异常，请重试失败项。");
    } finally {
      setBusyId(null);
    }
  }

  async function acknowledge(item: ReminderCenterItem) {
    await processItems([item], item.id);
  }

  async function acknowledgeAll() {
    await processItems(acknowledgeableItems, "all");
  }

  async function retryFailed() {
    await processItems(failedItems, "retry");
  }

  async function changeReminderStatus(reminderId: string, status: "OPEN" | "DONE" | "IGNORED") {
    if (busyId) return;
    setBusyId(`status-${reminderId}`);
    try {
      const response = await fetch(`/api/reminders/${reminderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: unknown } | null;
        setActionMessage(typeof body?.error === "string" ? body.error : "更新提醒状态失败，请重试。");
        return;
      }
      setActionMessage(status === "OPEN" ? "提醒已重新打开。" : "提醒已完成。");
      notifyReminderCenterChange();
      router.refresh();
    } catch {
      setActionMessage("网络异常，未能更新提醒状态，请重试。");
    } finally {
      setBusyId(null);
    }
  }

  function openCreateDrawer() {
    setEditingReminder(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(reminder: ReminderManagementRecord) {
    setEditingReminder(reminder);
    setDrawerOpen(true);
  }

  function openEditForItem(item: ReminderCenterItem) {
    const reminder = item.recordId ? reminders.find((candidate) => candidate.id === item.recordId) : null;
    if (reminder) openEditDrawer(reminder);
  }

  function handleReminderSaved(message: string) {
    setActionMessage(message);
    notifyReminderCenterChange();
    router.refresh();
  }

  function renderReminderContent(item: ReminderCenterItem) {
    return (
      <>
        <div className="addon-info-left">
          <strong className="addon-name">
            <Icon name={item.source === "system" ? "alarm-warning" : "notification-3"} size="card" />
            {item.title}
          </strong>
          <div className="addon-meta-text">
            <span>{item.assetName}</span>
            <span>{item.typeLabel}</span>
            <span>{dateText(item.date)}</span>
          </div>
        </div>
        <div className="addon-cost-right">
          <span className={`pill ${item.urgency === "overdue" || item.urgency === "today" ? "danger" : item.source === "system" ? "green" : ""}`}>
            {item.statusLabel}
          </span>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="overview-bar-card reminder-overview-card">
        <div className="overview-bar-main">
          <div className="overview-bar-main-stat">
            <span className="overview-bar-label">待处理事项</span>
            <strong className="overview-bar-number">{stats.total}<span className="overview-bar-unit"> 条</span></strong>
          </div>
          <div className="overview-bar-secondary">
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">已逾期</span>
              <strong className="overview-bar-value">{stats.overdue} <span className="overview-bar-unit">条</span></strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">今天</span>
              <strong className="overview-bar-value">{stats.today} <span className="overview-bar-unit">条</span></strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">30 天内</span>
              <strong className="overview-bar-value">{stats.upcoming} <span className="overview-bar-unit">条</span></strong>
            </div>
          </div>
        </div>
      </div>

      <section className="card asset-detail-section">
        <div className="asset-section-head reminder-list-head">
          <div>
            <span className="eyebrow">Reminder Inbox</span>
            <h2>待处理提醒</h2>
          </div>
          <div className="reminder-list-head-actions">
            <button className="btn primary btn-compact" type="button" onClick={openCreateDrawer} disabled={busyId !== null}>
              <Icon name="add" size="tag" />
              新建提醒
            </button>
            {acknowledgeableItems.length > 0 && (
              <button className="btn soft btn-compact" type="button" onClick={acknowledgeAll} disabled={busyId !== null}>
                <Icon name="check" size="tag" />
                {busyId === "all" ? "处理中…" : "全部已知悉"}
              </button>
            )}
          </div>
        </div>
        {actionMessage && (
          <div className="reminder-action-feedback" role="status" aria-live="polite">
            <span>{actionMessage}</span>
            {failedItems.length > 0 && (
              <button className="btn soft btn-compact" type="button" onClick={retryFailed} disabled={busyId !== null}>
                重试失败项 ({failedItems.length})
              </button>
            )}
          </div>
        )}
        {visibleItems.length > 0 ? (
          <div className="asset-timeline reminder-items" style={{ display: "block" }}>
            {visibleItems.map((item) => (
              <div className="addon-list-item reminder-list-item" key={item.id}>
                {item.href ? (
                  <Link className="reminder-list-item-link" href={item.href}>{renderReminderContent(item)}</Link>
                ) : (
                  <div className="reminder-list-item-link">{renderReminderContent(item)}</div>
                )}
                <div className="addon-actions reminder-list-actions">
                  {item.source === "manual" && item.recordId && (
                    <button className="record-icon-btn" type="button" onClick={() => openEditForItem(item)} disabled={busyId !== null}>编辑</button>
                  )}
                  {(item.source === "manual" || item.urgency === "overdue") && (
                    <button className="record-icon-btn" type="button" disabled={busyId !== null} onClick={() => void acknowledge(item)}>
                      {busyId === item.id ? "处理中" : "已知悉"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty reminder-empty">暂无需要处理的提醒事项。</div>
        )}
      </section>

      {completedReminders.length > 0 && (
        <section className="card asset-detail-section reminder-completed-card">
          <div className="asset-section-head reminder-list-head">
            <div>
              <span className="eyebrow">History</span>
              <h2>已完成提醒</h2>
            </div>
            <button className="btn soft btn-compact" type="button" onClick={() => setCompletedOpen((open) => !open)}>
              {completedOpen ? "收起记录" : `查看记录（${completedReminders.length}）`}
            </button>
          </div>
          {completedOpen && (
            <div className="asset-timeline reminder-items" style={{ display: "block" }}>
              {completedReminders.map((reminder) => {
                const content = (
                  <>
                    <div className="addon-info-left">
                      <strong className="addon-name"><Icon name="check" size="card" />{reminder.title}</strong>
                      <div className="addon-meta-text">
                        <span>{reminderAssetName(reminder)}</span>
                        <span>{dateText(reminder.date)}</span>
                      </div>
                    </div>
                    <div className="addon-cost-right"><span className={`pill ${reminder.status === "DONE" ? "green" : ""}`}>{reminderStatusLabel(reminder)}</span></div>
                  </>
                );
                return (
                  <div className="addon-list-item reminder-list-item reminder-completed-item" key={reminder.id}>
                    {reminder.asset ? <Link className="reminder-list-item-link" href={`/assets/${reminder.asset.id}`}>{content}</Link> : <div className="reminder-list-item-link">{content}</div>}
                    <div className="addon-actions reminder-list-actions">
                      <button className="record-icon-btn" type="button" onClick={() => openEditDrawer(reminder)} disabled={busyId !== null}>编辑</button>
                      <button className="record-icon-btn" type="button" onClick={() => void changeReminderStatus(reminder.id, "OPEN")} disabled={busyId !== null}>
                        {busyId === `status-${reminder.id}` ? "处理中" : "重新打开"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {drawerOpen && (
        <ReminderDrawer
          reminder={editingReminder}
          assets={assets}
          onClose={() => setDrawerOpen(false)}
          onSaved={handleReminderSaved}
        />
      )}
    </>
  );
}
