"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { dateText } from "@/lib/format";
import { dismissReminderCenterItems, type ReminderCenterItem } from "@/lib/reminder-center";

const storageKey = "seesum-reminder-center-acknowledged";

function readDismissedKeys() {
  if (typeof window === "undefined") return new Set<string>();
  try {
    const stored = window.localStorage.getItem(storageKey);
    const values = stored ? JSON.parse(stored) : [];
    return new Set(Array.isArray(values) ? values.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set<string>();
  }
}

function writeDismissedKeys(keys: Set<string>) {
  window.localStorage.setItem(storageKey, JSON.stringify(Array.from(keys)));
}

type Props = {
  items: ReminderCenterItem[];
};

export function ReminderCenterList({ items }: Props) {
  const router = useRouter();
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => new Set());
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setDismissedKeys(readDismissedKeys());
  }, []);

  const visibleItems = useMemo(() => dismissReminderCenterItems(items, dismissedKeys), [items, dismissedKeys]);

  async function acknowledge(item: ReminderCenterItem) {
    setBusyId(item.id);
    try {
      if (item.source === "system" && item.dismissKey) {
        const next = new Set(dismissedKeys);
        next.add(item.dismissKey);
        writeDismissedKeys(next);
        setDismissedKeys(next);
        return;
      }

      if (item.recordId) {
        const res = await fetch(`/api/reminders/${item.recordId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: "DONE" })
        });
        if (!res.ok) throw new Error("acknowledge failed");
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function acknowledgeAll() {
    setBusyId("all");
    try {
      const next = new Set(dismissedKeys);
      const manualIds: string[] = [];

      for (const item of visibleItems) {
        if (item.source === "system" && item.dismissKey) {
          next.add(item.dismissKey);
        } else if (item.recordId) {
          manualIds.push(item.recordId);
        }
      }

      if (manualIds.length > 0) {
        await Promise.all(manualIds.map((id) => fetch(`/api/reminders/${id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: "DONE" })
        })));
        router.refresh();
      }

      writeDismissedKeys(next);
      setDismissedKeys(next);
    } finally {
      setBusyId(null);
    }
  }

  if (visibleItems.length === 0) {
    return (
      <section className="card asset-detail-section">
        <div className="asset-section-head">
          <div>
            <span className="eyebrow">Reminder Inbox</span>
            <h2>待处理提醒</h2>
          </div>
        </div>
        <div className="empty">暂无需要处理的提醒事项。</div>
      </section>
    );
  }

  return (
    <section className="card asset-detail-section">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">Reminder Inbox</span>
          <h2>待处理提醒</h2>
        </div>
        <button className="btn soft btn-compact" type="button" onClick={acknowledgeAll} disabled={busyId === "all"}>
          <Icon name="check" size="tag" />
          全部已知悉
        </button>
      </div>
      <div className="asset-timeline" style={{ display: "block" }}>
        {visibleItems.map((item) => {
          const content = (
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
              <div className="addon-actions">
                <button className="record-icon-btn" type="button" disabled={busyId === item.id} onClick={(event) => { event.preventDefault(); acknowledge(item); }}>
                  已知悉
                </button>
              </div>
            </>
          );

          return item.href ? (
            <Link className="addon-list-item reminder-list-item" href={item.href} key={item.id}>
              {content}
            </Link>
          ) : (
            <div className="addon-list-item reminder-list-item" key={item.id}>
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}
