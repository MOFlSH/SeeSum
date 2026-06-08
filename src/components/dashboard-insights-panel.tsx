"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { currency, dateText } from "@/lib/format";
import {
  collectOverdueDismissKeys,
  countInsightItems,
  filterDismissedInsightGroups,
  groupDashboardInsightItems,
  isOverdueDashboardInsight,
  type DashboardInsightItem
} from "@/lib/dashboard-insight-dismissal";

const storageKey = "seesum-dashboard-overdue-acknowledged";
const dashboardInsightLimit = 4;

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

  useEffect(() => {
    setDismissedKeys(readDismissedKeys());
  }, []);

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

  function acknowledgeOverdueItems() {
    const next = new Set(dismissedKeys);
    for (const key of collectOverdueDismissKeys(allGroups)) {
      next.add(key);
    }
    writeDismissedKeys(next);
    setDismissedKeys(next);
  }

  return (
    <>
      {visibleGroups.map((group) => (
        <div className="insight-section" key={group.title}>
          <div className="insight-section-head">
            <div className="insight-title"><Icon name={group.icon} size="card" />{group.title}</div>
            {group.items.some(isOverdueDashboardInsight) && (
              <button className="btn soft btn-compact" type="button" onClick={acknowledgeOverdueItems}>
                <Icon name="check" size="tag" />
                已知悉
              </button>
            )}
          </div>
          <div className="insight-list">
            {group.items.map((item) => (
              <Link className="insight-item" href={item.href} key={item.id}>
                <span>
                  <strong>{item.title}</strong>
                  <span className="muted" style={{ display: "block" }}>
                    {item.amount !== undefined ? `${currency(item.amount)} · ` : ""}
                    {dateText(item.date)} · {remainingDaysText(item.daysRemaining)}
                  </span>
                </span>
                <span className={`pill${item.daysRemaining < 0 ? " danger" : ""}`}>{item.type}</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
      {hiddenCount > 0 && (
        <div className="insight-actions">
          <div className="insight-more">还有 {hiddenCount} 条事项</div>
        </div>
      )}
    </>
  );
}
