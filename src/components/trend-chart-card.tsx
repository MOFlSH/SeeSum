"use client";

import { useState } from "react";
import { ValueTrend } from "@/components/charts";

type TrendPoint = {
  name: string;
  value: number;
};

export type DomainTrends = {
  assets: { thisYear: TrendPoint[]; all: TrendPoint[] };
  subscriptions: { thisYear: TrendPoint[]; all: TrendPoint[] };
  games: { thisYear: TrendPoint[]; all: TrendPoint[] };
};

type DomainKey = keyof DomainTrends;
type TrendRange = keyof DomainTrends[DomainKey];

const DOMAIN_LABELS: Record<DomainKey, { title: string; unit: string }> = {
  assets: { title: "实物新增投入", unit: "期间新增" },
  subscriptions: { title: "订阅实际支付", unit: "paid 账单" },
  games: { title: "游戏新增投入", unit: "期间新增" },
};

export function TrendChartCard({ domainTrends }: { domainTrends: DomainTrends }) {
  const [domain, setDomain] = useState<DomainKey>("assets");
  const [range, setRange] = useState<TrendRange>("thisYear");

  const activeData = domainTrends[domain][range];

  return (
    <div className="card chart-card">
      <div className="chart-card-head">
        <div>
          <h2>{DOMAIN_LABELS[domain].title}趋势</h2>
          <span className="pill">{DOMAIN_LABELS[domain].unit}</span>
        </div>
        <div className="chart-card-actions">
          <div className="range-pills" role="group" aria-label="趋势业务域">
            {(Object.keys(DOMAIN_LABELS) as DomainKey[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`pill ${domain === key ? "green" : ""}`}
                aria-pressed={domain === key}
                onClick={() => setDomain(key)}
                style={{ border: "none", cursor: "pointer", font: "inherit", outline: "none" }}
              >
                {DOMAIN_LABELS[key].title.replace("新增投入", "").replace("实际支付", "")}
              </button>
            ))}
          </div>
          <div className="range-pills" role="group" aria-label="趋势时间范围">
            <button
              type="button"
              className={`pill ${range === "thisYear" ? "green" : ""}`}
              aria-pressed={range === "thisYear"}
              onClick={() => setRange("thisYear")}
              style={{ border: "none", cursor: "pointer", font: "inherit", outline: "none" }}
            >
              今年
            </button>
            <button
              type="button"
              className={`pill ${range === "all" ? "green" : ""}`}
              aria-pressed={range === "all"}
              onClick={() => setRange("all")}
              style={{ border: "none", cursor: "pointer", font: "inherit", outline: "none" }}
            >
              全部
            </button>
          </div>
        </div>
      </div>
      {activeData.length === 0 ? (
        <div className="dashboard-empty-state">
          <div><strong>当前范围暂无数据</strong><p>有事件记录后这里会形成趋势。</p></div>
        </div>
      ) : (
        <ValueTrend data={activeData} />
      )}
    </div>
  );
}
