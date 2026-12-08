"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { StatisticsReport, StatisticsScope } from "@/lib/statistics/types";
import { StatisticsDomainTabs } from "./statistics-domain-tabs";
import { StatisticsRangeFilter } from "./statistics-range-filter";
import { StatisticsContent } from "./statistics-content";

export type RangePreset = "month" | "30d" | "90d" | "year" | "all" | "custom";

export function StatisticsShell({ report }: { report: StatisticsReport }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function updateParams(next: Record<string, string | undefined>) {
    startTransition(() => {
      const params = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries(next)) {
        if (value === undefined || value === "") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }
      const qs = params.toString();
      router.replace(qs ? `/insights?${qs}` : "/insights");
    });
  }

  function handleScopeChange(scope: StatisticsScope) {
    updateParams({ scope: scope === "overview" ? undefined : scope });
  }

  function handleRangeChange(preset: RangePreset, from?: string, to?: string) {
    if (preset === "custom" && from && to) {
      updateParams({ preset: "custom", from, to });
    } else {
      updateParams({ preset, from: undefined, to: undefined });
    }
  }

  return (
    <section className="statistics-page">
      <div className="statistics-header">
        <div>
          <h1>统计分析</h1>
          <p className="statistics-subtitle">
            统一查看实物资产、订阅服务与游戏库的投入、支出与利用效率，三类金额分域展示，不合并计算。
          </p>
        </div>
        {isPending && <span className="statistics-refreshing pill">刷新中</span>}
      </div>

      <StatisticsDomainTabs
        activeScope={report.meta.scope}
        onScopeChange={handleScopeChange}
      />

      <StatisticsRangeFilter
        meta={report.meta}
        onRangeChange={handleRangeChange}
      />

      <div className="statistics-layout">
        <StatisticsContent report={report} />
      </div>
    </section>
  );
}
