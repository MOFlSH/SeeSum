"use client";

import { SlidingPills } from "@/components/sliding-pills";
import { useState } from "react";
import { ValueTrend } from "@/components/charts";
import { currency } from "@/lib/format";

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

/** 有效（非零）点数少于这个数时，完整坐标轴图表几乎全是空白，改用条形摘要。 */
const SPARSE_THRESHOLD = 4;

const DOMAIN_LABELS: Record<DomainKey, { title: string; unit: string }> = {
  assets: { title: "实物新增投入", unit: "期间新增" },
  subscriptions: { title: "订阅实际支付", unit: "paid 账单" },
  games: { title: "游戏净支出", unit: "净支出" },
};

export function TrendChartCard({ domainTrends }: { domainTrends: DomainTrends }) {
  const [domain, setDomain] = useState<DomainKey>("assets");
  const [range, setRange] = useState<TrendRange>("thisYear");

  const activeData = domainTrends[domain][range];
  const maxValue = Math.max(1, ...activeData.map((point) => point.value));
  const isSparse = activeData.filter((point) => point.value > 0).length < SPARSE_THRESHOLD;

  return (
    <div className="card chart-card">
      <div className="chart-card-head">
        <div>
          <h2>{DOMAIN_LABELS[domain].title}趋势</h2>
          <span className="pill">{DOMAIN_LABELS[domain].unit}</span>
        </div>
      </div>
      <div className="chart-card-toolbar">
        <SlidingPills className="range-pills" tone="accent" role="group" aria-label="趋势业务域">
          {(Object.keys(DOMAIN_LABELS) as DomainKey[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`pill ${domain === key ? "green" : ""}`}
              aria-pressed={domain === key}
              onClick={() => setDomain(key)}
              style={{ border: "none", cursor: "pointer", font: "inherit" }}
            >
              {DOMAIN_LABELS[key].title.replace("新增投入", "").replace("实际支付", "")}
            </button>
          ))}
        </SlidingPills>
        <SlidingPills className="range-pills" tone="accent" role="group" aria-label="趋势时间范围">
          <button
            type="button"
            className={`pill ${range === "thisYear" ? "green" : ""}`}
            aria-pressed={range === "thisYear"}
            onClick={() => setRange("thisYear")}
            style={{ border: "none", cursor: "pointer", font: "inherit" }}
          >
            今年
          </button>
          <button
            type="button"
            className={`pill ${range === "all" ? "green" : ""}`}
            aria-pressed={range === "all"}
            onClick={() => setRange("all")}
            style={{ border: "none", cursor: "pointer", font: "inherit" }}
          >
            全部
          </button>
        </SlidingPills>
      </div>
      {activeData.length === 0 ? (
        <div className="dashboard-empty-state">
          <div><strong>当前范围暂无数据</strong><p>有事件记录后这里会形成趋势。</p></div>
        </div>
      ) : isSparse ? (
        <div className="trend-sparse">
          {activeData.map((point) => (
            <div className="trend-sparse-row" key={point.name}>
              <span className="trend-sparse-label">{point.name}</span>
              <span className="trend-sparse-track">
                <span style={{ width: `${point.value > 0 ? Math.max(2, (point.value / maxValue) * 100) : 0}%` }} />
              </span>
              <strong className="trend-sparse-value">{currency(point.value)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <ValueTrend data={activeData} />
      )}
    </div>
  );
}
