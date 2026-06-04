"use client";

import { useState } from "react";
import { ValueTrend } from "@/components/charts";
import { currency } from "@/lib/format";

type TrendPoint = {
  name: string;
  value: number;
};

type TrendChartCardProps = {
  thisYearTrend: TrendPoint[];
  allTrend: TrendPoint[];
  currentHolding: number;
};

export function TrendChartCard({ thisYearTrend, allTrend, currentHolding }: TrendChartCardProps) {
  const [range, setRange] = useState<"year" | "all">("year");

  const activeData = range === "year" ? thisYearTrend : allTrend;

  return (
    <div className="card chart-card">
      <div className="chart-card-head">
        <div>
          <h2>资产总值趋势</h2>
          <strong>{currency(currentHolding)}</strong>
        </div>
        <div className="range-pills">
          <button
            type="button"
            className={`pill ${range === "year" ? "green" : ""}`}
            onClick={() => setRange("year")}
            style={{ border: "none", cursor: "pointer", font: "inherit", background: "none", outline: "none" }}
          >
            今年
          </button>
          <button
            type="button"
            className={`pill ${range === "all" ? "green" : ""}`}
            onClick={() => setRange("all")}
            style={{ border: "none", cursor: "pointer", font: "inherit", background: "none", outline: "none" }}
          >
            全部
          </button>
        </div>
      </div>
      <ValueTrend data={activeData} />
    </div>
  );
}
