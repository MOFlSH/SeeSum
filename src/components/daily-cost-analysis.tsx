"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Icon } from "@/components/icon";
import { buildDailyCostAnalysis, type DailyCostPoint } from "@/lib/daily-cost-analysis";
import { currency } from "@/lib/format";
import type { Asset, Category, Location, Tag } from "@/lib/types";

const chartGrid = "var(--line)";
const chartTick = { fill: "var(--weak)", fontSize: 12 };
const chartPrimary = "var(--chart-primary)";
const chartPrimaryStrong = "var(--chart-primary-strong)";

const AssetDrawer = dynamic(() => import("@/components/asset-drawer").then((mod) => mod.AssetDrawer), { loading: () => null });

type Props = {
  assetId: string;
  assetName: string;
  purchaseDate?: string | Date | null;
  status: string;
  soldDate?: string | Date | null;
  retiredDate?: string | Date | null;
  lostDate?: string | Date | null;
  totalCost: number;
  targetDailyCost?: number | null;
  asset?: Asset | null;
  meta?: { categories: Category[]; tags: Tag[]; locations: Location[] };
};

function moneyPerDay(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  return `¥${value.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/天`;
}

function compactNumber(value: number) {
  if (Math.abs(value) >= 10000) return `${Number((value / 10000).toFixed(1))}w`;
  if (Math.abs(value) >= 1000) return `${Number((value / 1000).toFixed(1))}k`;
  return `${Number(value.toFixed(0))}`;
}

function longDate(value: Date) {
  const parts = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}年${month}月${day}日`;
}

function DailyCostTooltip({ active, payload }: { active?: boolean; payload?: { payload: DailyCostPoint }[] }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="daily-cost-tooltip">
      <strong>{item.date}</strong>
      <span>第 {item.day} 天</span>
      <span>{moneyPerDay(item.value)}</span>
    </div>
  );
}

export function DailyCostChart({ data, targetDailyCost }: { data: DailyCostPoint[]; targetDailyCost?: number | null }) {
  const maxVal = useMemo(() => {
    if (!data || data.length === 0) return 1;
    return Math.max(...data.map((d) => d.value), 1);
  }, [data]);

  const ticks = useMemo(() => {
    const res = [1];
    let current = 10;
    while (current <= maxVal * 2) {
      res.push(current);
      current *= 10;
    }
    return res;
  }, [maxVal]);

  return (
    <ResponsiveContainer width="100%" height={272}>
      <AreaChart data={data} margin={{ top: 14, right: 18, left: 8, bottom: 0 }}>
        <defs>
          <linearGradient id="dailyCostWash" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={chartPrimary} stopOpacity={0.28} />
            <stop offset="100%" stopColor={chartPrimary} stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={chartGrid} strokeDasharray="4 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={chartTick} minTickGap={28} />
        <YAxis
          scale="log"
          domain={[1, "auto"]}
          ticks={ticks}
          tickLine={false}
          axisLine={false}
          tick={chartTick}
          tickFormatter={(value) => (value === 1 ? "0" : compactNumber(Number(value)))}
          width={40}
        />
        <Tooltip content={<DailyCostTooltip />} />
        {targetDailyCost ? <ReferenceLine y={targetDailyCost} stroke={chartPrimary} strokeDasharray="4 7" strokeOpacity={0.72} label={{ value: `目标 ${moneyPerDay(targetDailyCost)}`, fill: chartPrimaryStrong, fontSize: 11, position: "insideBottomRight", offset: 8 }} /> : null}
        <Area type="monotone" dataKey="value" stroke={chartPrimaryStrong} strokeWidth={3} fill="url(#dailyCostWash)" dot={false} activeDot={{ r: 4, fill: "var(--forest)", stroke: "var(--surface)", strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TargetCostProgressCard({ analysis, onOpen }: { analysis: ReturnType<typeof buildDailyCostAnalysis>; onOpen: () => void }) {
  if (analysis.reason) return null;
  const hasTarget = Boolean(analysis.targetDailyCost);

  return (
    <section className="card daily-cost-card target-cost-card">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">Target</span>
          <h2>目标成本</h2>
        </div>
        <button className="btn secondary btn-compact" onClick={onOpen} type="button"><Icon name="flag" size="card" />{hasTarget ? "调整目标" : "设置目标"}</button>
      </div>
      {analysis.targetDailyCost ? (
        <>
          <div className="target-cost-stats">
            <div><span>当前成本</span><strong>{moneyPerDay(analysis.currentDailyCost)}</strong></div>
            <div><span>进度</span><strong>{analysis.progress?.toFixed(2)}%</strong></div>
            <div><span>目标成本</span><strong>{moneyPerDay(analysis.targetDailyCost)}</strong></div>
          </div>
          <div className="target-progress-track"><span style={{ width: `${analysis.progress ?? 0}%` }} /></div>
          <div className="target-cost-foot">
            {analysis.ended
              ? <strong>{analysis.achieved ? "已达成目标" : `资产${analysis.endedLabel}`}</strong>
              : analysis.achieved
                ? <strong>已达成目标</strong>
                : <span>预计达成：{analysis.targetDate ? longDate(analysis.targetDate) : "-"}</span>}
            <span>{analysis.ended ? `实际持有 ${analysis.heldDays} 天` : `还剩 ${analysis.remainingDays} 天`}</span>
          </div>
        </>
      ) : (
        <div className="target-empty">
          <strong>尚未设置目标日均成本</strong>
          <span>目标用于估算成本摊平时间，不代表实际使用率。</span>
          <button className="btn secondary btn-compact" onClick={onOpen} type="button">设置目标</button>
        </div>
      )}
    </section>
  );
}

export function DailyCostAnalysisSection(props: Props) {
  const router = useRouter();
  const [editingTarget, setEditingTarget] = useState(false);
  const analysis = useMemo(() => buildDailyCostAnalysis(props), [props.purchaseDate, props.status, props.soldDate, props.retiredDate, props.lostDate, props.totalCost, props.targetDailyCost]);

  function openTargetEditor() {
    if (props.asset && props.meta) setEditingTarget(true);
  }

  if (analysis.reason) {
    const reasonText = analysis.reason === "missingPurchaseDate"
      ? "需要补充购买日期后才能计算日均成本。"
      : analysis.reason === "missingEndDate"
        ? `需要补充${analysis.missingDateLabel}后才能计算日均成本。`
        : analysis.reason === "invalidDate"
          ? "日期顺序异常，请核对购买日期与结束日期。"
          : analysis.reason === "recoveredCost"
            ? "卖出回收已覆盖全部投入，日均成本为负值。"
            : "该资产暂无可摊薄的投入成本。";
    return (
      <section className="card daily-cost-analysis-section">
        <div className="daily-cost-empty">
          <Icon name="line-chart" size={24} />
          <strong>{reasonText}</strong>
        </div>
      </section>
    );
  }

  return (
    <section className="daily-cost-analysis-section">
      <div className="daily-cost-grid">
        <section className="card daily-cost-card">
          <div className="asset-section-head">
            <div>
              <span className="eyebrow">Trend</span>
              <h2>日均成本</h2>
            </div>
            <div className="daily-cost-meta">
              <span>持有 {analysis.heldDays} 天</span>
            </div>
          </div>
          <div className="daily-cost-value-box">
            <strong>{moneyPerDay(analysis.currentDailyCost)}</strong>
          </div>
          <DailyCostChart data={analysis.chartData} targetDailyCost={analysis.targetDailyCost} />
        </section>
        <TargetCostProgressCard analysis={analysis} onOpen={openTargetEditor} />
      </div>
      {editingTarget && props.asset && props.meta && (
        <AssetDrawer
          asset={props.asset}
          meta={props.meta}
          focusTargetGoal
          onClose={() => setEditingTarget(false)}
          onSaved={() => {
            setEditingTarget(false);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
