"use client";

import { SlidingPills } from "@/components/sliding-pills";
import { useState } from "react";
import { DatePicker } from "@/components/date-picker";
import type { StatisticsPreset } from "@/lib/statistics/types";
import type { RangePreset } from "./statistics-shell";

const PRESETS: { key: RangePreset; label: string }[] = [
  { key: "month", label: "本月" },
  { key: "30d", label: "近 30 天" },
  { key: "90d", label: "近 90 天" },
  { key: "year", label: "今年" },
  { key: "all", label: "全部" },
  { key: "custom", label: "自定义" },
];

export function StatisticsRangeFilter({
  meta,
  onRangeChange,
}: {
  meta: { preset: StatisticsPreset; from: string; to: string };
  onRangeChange: (preset: RangePreset, from?: string, to?: string) => void;
}) {
  const activePreset: RangePreset = meta.preset;
  const [from, setFrom] = useState(meta.preset === "custom" ? meta.from : "");
  const [to, setTo] = useState(meta.preset === "custom" ? meta.to : "");
  const [error, setError] = useState<string | null>(null);

  function applyCustom() {
    if (!from || !to) {
      setError("请选择开始与结束日期");
      return;
    }
    if (from > to) {
      setError("开始日期不能晚于结束日期");
      return;
    }
    const today = new Date();
    const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    if (to > todayISO) {
      setError("结束日期不能晚于今天");
      return;
    }
    setError(null);
    onRangeChange("custom", from, to);
  }

  return (
    <div className="statistics-range-filter" role="group" aria-label="时间范围">
      <SlidingPills className="statistics-preset-tabs" tone="solid" role="tablist">
        {PRESETS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={activePreset === item.key}
            className={activePreset === item.key ? "active" : ""}
            onClick={() => {
              setError(null);
              onRangeChange(item.key);
            }}
          >
            {item.label}
          </button>
        ))}
      </SlidingPills>

      {activePreset === "custom" && (
        <div className="statistics-custom-range">
          <DatePicker name="from" label="开始" value={from} onChange={setFrom} />
          <span className="statistics-range-separator">至</span>
          <DatePicker name="to" label="结束" value={to} onChange={setTo} />
          <button type="button" className="btn small" onClick={applyCustom}>应用</button>
          {error && <span className="statistics-range-error">{error}</span>}
        </div>
      )}
    </div>
  );
}
