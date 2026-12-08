"use client";

import { SlidingPills } from "@/components/sliding-pills";
import type { StatisticsScope } from "@/lib/statistics/types";

const TABS: { scope: StatisticsScope; label: string }[] = [
  { scope: "overview", label: "总览" },
  { scope: "assets", label: "实物资产" },
  { scope: "subscriptions", label: "订阅服务" },
  { scope: "games", label: "游戏库" },
];

export function StatisticsDomainTabs({
  activeScope,
  onScopeChange,
}: {
  activeScope: StatisticsScope;
  onScopeChange: (scope: StatisticsScope) => void;
}) {
  return (
    <SlidingPills className="statistics-domain-tabs" role="tablist" aria-label="统计业务域">
      {TABS.map((tab) => {
        const active = tab.scope === activeScope;
        return (
          <button
            key={tab.scope}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? "active" : ""}
            onClick={() => onScopeChange(tab.scope)}
            onKeyDown={(event) => {
              // 左右方向键在 tabs 间移动
              const index = TABS.findIndex((item) => item.scope === tab.scope);
              if (event.key === "ArrowRight") {
                event.preventDefault();
                const next = TABS[(index + 1) % TABS.length];
                onScopeChange(next.scope);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                const next = TABS[(index - 1 + TABS.length) % TABS.length];
                onScopeChange(next.scope);
              }
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </SlidingPills>
  );
}
