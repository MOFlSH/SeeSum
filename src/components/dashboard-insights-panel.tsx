"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { currency, dateText } from "@/lib/format";
import {
  countInsightItems,
  dashboardInsightDismissKey,
  filterDismissedInsightGroups,
  groupDashboardInsightItems,
  isOverdueDashboardInsight,
  type DashboardInsightItem
} from "@/lib/dashboard-insight-dismissal";

const storageKey = "seesum-dashboard-overdue-acknowledged";
const dashboardInsightLimit = 4;
const undoWindowMs = 8000;

function remainingDaysText(days: number) {
  if (days > 0) return `剩余 ${days} 天`;
  if (days === 0) return "今天";
  return `已逾期 ${Math.abs(days)} 天`;
}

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
  items: DashboardInsightItem[];
};

export function DashboardInsightsPanel({ items }: Props) {
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => new Set());
  const [undo, setUndo] = useState<{ key: string; title: string } | null>(null);
  const undoTimer = useRef(0);

  useEffect(() => {
    setDismissedKeys(readDismissedKeys());
  }, []);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const allGroups = useMemo(() => groupDashboardInsightItems(items), [items]);
  const filteredGroups = useMemo(
    () => filterDismissedInsightGroups(allGroups, dismissedKeys),
    [allGroups, dismissedKeys]
  );
  const visibleItems = useMemo(
    () => filteredGroups.flatMap((group) => group.items).slice(0, dashboardInsightLimit),
    [filteredGroups]
  );
  const visibleGroups = useMemo(() => groupDashboardInsightItems(visibleItems), [visibleItems]);
  const hiddenCount = Math.max(0, countInsightItems(filteredGroups) - visibleItems.length);

  function acknowledgeItem(item: DashboardInsightItem) {
    const key = dashboardInsightDismissKey(item);
    const next = new Set(dismissedKeys);
    next.add(key);
    writeDismissedKeys(next);
    setDismissedKeys(next);
    setUndo({ key, title: item.title });
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), undoWindowMs);
  }

  function undoAcknowledge() {
    if (!undo) return;
    const next = new Set(dismissedKeys);
    next.delete(undo.key);
    writeDismissedKeys(next);
    setDismissedKeys(next);
    window.clearTimeout(undoTimer.current);
    setUndo(null);
  }

  if (visibleGroups.length === 0) {
    return <div className="insight-panel-empty">近 30 天没有需要处理的事项。</div>;
  }

  return (
    <>
      {visibleGroups.map((group) => (
        <div className="insight-section" key={group.title}>
          <div className="insight-section-head">
            <div className="insight-title"><Icon name={group.icon} size="card" />{group.title}</div>
          </div>
          <div className="insight-list">
            {group.items.map((item) => (
              <div className="insight-item" key={item.id}>
                <Link className="insight-item-link" href={item.href}>
                  <span>
                    <strong>{item.title}</strong>
                    <span className="muted" style={{ display: "block" }}>
                      {item.amount !== undefined ? `${currency(item.amount)} · ` : item.type.includes("续费") ? "金额待确认 · " : ""}
                      {dateText(item.date)} · {remainingDaysText(item.daysRemaining)}
                    </span>
                  </span>
                  <span className={`pill${item.daysRemaining < 0 ? " danger" : ""}`}>{item.type}</span>
                </Link>
                {isOverdueDashboardInsight(item) && (
                  <button
                    className="insight-ack-btn"
                    type="button"
                    aria-label={`已知悉「${item.title}」`}
                    title="已知悉"
                    onClick={() => acknowledgeItem(item)}
                  >
                    <Icon name="check" size="tag" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      {hiddenCount > 0 && (
        <div className="insight-actions">
          <Link className="insight-more" href="/reminders">
            还有 {hiddenCount} 条事项<Icon name="arrow-right-s" size="tag" />
          </Link>
        </div>
      )}
      {undo && (
        <div className="asset-toast" role="status">
          已已知悉「{undo.title}」
          <button className="insight-undo-btn" type="button" onClick={undoAcknowledge}>撤销</button>
        </div>
      )}
    </>
  );
}
