"use client";

import { useMemo, useState } from "react";
import { SoftAreaChart, SoftBarChart, StackedStatusChart } from "@/components/charts";
import { Icon } from "@/components/icon";
import { currency, dailyCost, daysBetween } from "@/lib/format";

type InsightAsset = {
  id: string;
  name: string;
  status: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  price: number;
  soldPrice?: number | null;
  purchaseDate?: string | null;
  soldDate?: string | null;
  retiredDate?: string | null;
  lostDate?: string | null;
  category?: { name: string; color: string } | null;
  addOnCost: number;
  maintenanceCost: number;
};

const ranges = [
  { key: "all", label: "全部", days: null },
  { key: "month", label: "本月", days: 31 },
  { key: "7d", label: "近 7 天", days: 7 },
  { key: "30d", label: "近 30 天", days: 30 },
  { key: "90d", label: "近 90 天", days: 90 },
  { key: "180d", label: "近 180 天", days: 180 }
] as const;

function addDays(date: Date, offset: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + offset);
  return next;
}

function formatPoint(date: Date, compact: boolean) {
  return compact ? `${date.getMonth() + 1}.${date.getDate()}` : `${date.getMonth() + 1}月`;
}

function bucketHoldDays(days: number) {
  if (days < 90) return "0-3 个月";
  if (days < 180) return "3-6 个月";
  if (days < 365) return "6个月-1年";
  if (days < 1095) return "1-3 年";
  return "3 年以上";
}

function buildPoints(days: number | null) {
  const now = new Date();
  if (!days) {
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(now);
      date.setMonth(date.getMonth() - (6 - index));
      return date;
    });
  }
  const steps = days <= 7 ? 7 : 8;
  return Array.from({ length: steps }, (_, index) => addDays(now, -days + Math.round((days / (steps - 1)) * index)));
}

export function InsightsClient({ assets }: { assets: InsightAsset[] }) {
  const [activeTab, setActiveTab] = useState<"trend" | "insight">("trend");
  const [rangeKey, setRangeKey] = useState<(typeof ranges)[number]["key"]>("all");
  const activeRange = ranges.find((item) => item.key === rangeKey) ?? ranges[0];

  const data = useMemo(() => {
    const points = buildPoints(activeRange.days);
    const compactLabel = Boolean(activeRange.days);
    const rangeStart = activeRange.days ? addDays(new Date(), -activeRange.days) : null;
    const inRange = (asset: InsightAsset) => !rangeStart || (asset.purchaseDate && new Date(asset.purchaseDate) >= rangeStart);
    const shownAssets = assets.filter((asset) => !rangeStart || inRange(asset));
    const currentHolding = assets.reduce((sum, asset) => {
      if (asset.status === "LOST") return sum;
      if (asset.status === "SOLD") return sum + (asset.soldPrice ?? 0);
      return sum + asset.price;
    }, 0);
    const activeDailyCost = assets.filter((asset) => asset.status !== "LOST").reduce((sum, asset) => sum + dailyCost(asset), 0);
    const purchaseTotal = shownAssets.reduce((sum, asset) => sum + asset.price, 0);
    const valueTrend = points.map((date) => ({
      name: formatPoint(date, compactLabel),
      value: assets.filter((asset) => asset.purchaseDate && new Date(asset.purchaseDate) <= date).reduce((sum, asset) => sum + asset.price, 0)
    }));
    const statusTrend = points.map((date) => {
      const point = { name: formatPoint(date, compactLabel), active: 0, retired: 0, sold: 0 };
      for (const asset of assets) {
        if (!asset.purchaseDate || new Date(asset.purchaseDate) > date || asset.status === "LOST") continue;
        if (asset.status === "ACTIVE") point.active += asset.price;
        if (asset.status === "RETIRED") point.retired += asset.price;
        if (asset.status === "SOLD") point.sold += asset.soldPrice ?? 0;
      }
      return point;
    });
    const purchaseTrend = points.map((date, index) => {
      const previous = index === 0 ? addDays(date, activeRange.days ? -Math.max(1, activeRange.days / points.length) : -30) : points[index - 1];
      return {
        name: formatPoint(date, compactLabel),
        value: assets.filter((asset) => asset.purchaseDate && new Date(asset.purchaseDate) > previous && new Date(asset.purchaseDate) <= date).reduce((sum, asset) => sum + asset.price, 0)
      };
    });
    const dailyTrend = points.map((date) => ({
      name: formatPoint(date, compactLabel),
      value: Math.round(assets.filter((asset) => asset.purchaseDate && new Date(asset.purchaseDate) <= date && asset.status !== "LOST").reduce((sum, asset) => sum + asset.price / daysBetween(asset.purchaseDate, date), 0))
    }));
    const categoryDistribution = Object.values(
      shownAssets.reduce<Record<string, { name: string; value: number; count: number; color: string }>>((acc, asset) => {
        const name = asset.category?.name ?? "未分类";
        acc[name] ??= { name, value: 0, count: 0, color: asset.category?.color ?? "#7fa36f" };
        acc[name].value += asset.price;
        acc[name].count += 1;
        return acc;
      }, {})
    ).sort((a, b) => b.value - a.value);
    const costRank = [...shownAssets].sort((a, b) => dailyCost(b) - dailyCost(a));
    const highValueRank = [...shownAssets].sort((a, b) => b.price - a.price);
    const addOnMaintenanceRank = [...shownAssets].map((asset) => ({ ...asset, value: asset.addOnCost + asset.maintenanceCost })).filter((asset) => asset.value > 0).sort((a, b) => b.value - a.value);
    const holdBuckets = Object.entries(shownAssets.reduce<Record<string, number>>((acc, asset) => {
      const key = bucketHoldDays(daysBetween(asset.purchaseDate));
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {}));
    const averageHoldDays = Math.round(shownAssets.reduce((sum, asset) => sum + daysBetween(asset.purchaseDate), 0) / Math.max(1, shownAssets.length));
    const longestHeld = [...shownAssets].sort((a, b) => daysBetween(b.purchaseDate) - daysBetween(a.purchaseDate))[0];
    const soldAssets = shownAssets.filter((asset) => asset.status === "SOLD" && asset.soldPrice);
    const retentionRank = soldAssets.map((asset) => ({ ...asset, value: Math.round(((asset.soldPrice ?? 0) / asset.price) * 100), days: daysBetween(asset.purchaseDate) })).sort((a, b) => b.value - a.value);
    const thisPeriod = purchaseTrend[purchaseTrend.length - 1]?.value ?? 0;
    const previousPeriod = purchaseTrend[purchaseTrend.length - 2]?.value ?? 0;
    const growth = previousPeriod > 0 ? Math.round(((thisPeriod - previousPeriod) / previousPeriod) * 100) : thisPeriod > 0 ? 100 : 0;
    return {
      shownAssets,
      currentHolding,
      activeDailyCost,
      purchaseTotal,
      valueTrend,
      statusTrend,
      purchaseTrend,
      dailyTrend,
      categoryDistribution,
      costRank,
      highValueRank,
      addOnMaintenanceRank,
      holdBuckets,
      averageHoldDays,
      longestHeld,
      retentionRank,
      growth,
      highestDaily: costRank[0],
      lowestDaily: [...costRank].reverse()[0],
      topCategory: categoryDistribution[0]
    };
  }, [assets, activeRange]);

  return (
    <section className="insights-page">
      <div className="insights-hero">
        <div>
          <div className="insights-tabs" role="tablist">
            <button className={activeTab === "trend" ? "active" : ""} onClick={() => setActiveTab("trend")} type="button" role="tab" aria-selected={activeTab === "trend"}>趋势</button>
            <button className={activeTab === "insight" ? "active" : ""} onClick={() => setActiveTab("insight")} type="button" role="tab" aria-selected={activeTab === "insight"}>洞悉</button>
          </div>
          <p>{activeTab === "trend" ? "查看资产总值、状态、购入与日均成本变化。" : "发现资产结构、排行、持有时长与保值表现。"}</p>
        </div>
        <button className="round-action" onClick={() => window.print()} type="button" aria-label="打印"><Icon name="share-box" size={18} /></button>
      </div>

      <div className="period-tabs" role="tablist">
        {ranges.map((item) => <button className={item.key === rangeKey ? "active" : ""} onClick={() => setRangeKey(item.key)} type="button" key={item.key} role="tab" aria-selected={item.key === rangeKey}>{item.label}</button>)}
      </div>

      {activeTab === "trend" ? (
        <div className="trend-stack">
          <section className="trend-card large">
            <div className="trend-card-head"><div><h2>资产总值</h2><span>总价值</span><strong>{currency(data.currentHolding)}</strong></div><div><span>数量</span><strong>{assets.length}</strong></div></div>
            <SoftAreaChart data={data.valueTrend} height={300} />
          </section>
          <section className="trend-card">
            <div className="trend-card-title"><h2>资产状态</h2><div className="segmented"><span className="active">金额</span></div></div>
            <div className="status-legend"><span><i className="green" />服役中</span><span><i className="yellow" />已退役</span><span><i className="gray" />已卖出</span></div>
            <StackedStatusChart data={data.statusTrend} />
          </section>
          <section className="trend-card"><div className="trend-card-head"><div><h2>新增资产</h2><span>当前范围购入</span><strong>{currency(data.purchaseTotal)}</strong></div></div><SoftBarChart data={data.purchaseTrend} height={280} /></section>
          <section className="trend-card"><div className="trend-card-head"><div><h2>日均成本</h2><span>当前日均</span><strong>{currency(data.activeDailyCost)} / 天</strong></div></div><SoftAreaChart data={data.dailyTrend} height={280} /></section>
        </div>
      ) : (
        <>
          <section className="smart-card">
            <div className="smart-card-head"><div><Icon name="sparkling" size={18} fill /><h2>智能发现</h2><span className="pill">本地统计</span></div><Icon name="arrow-up-s" size="card" /></div>
            <div className="smart-list">
              <div><span>购入环比上一段</span><strong>{data.growth >= 0 ? `增长 ${data.growth}%` : `减少 ${Math.abs(data.growth)}%`}</strong><Icon name="arrow-right-s" size="tag" /></div>
              <div><span>最高日均成本</span><strong>{data.highestDaily?.name ?? "-"}</strong><Icon name="arrow-right-s" size="tag" /></div>
              <div><span>最低日均成本</span><strong>{data.lowestDaily?.name ?? "-"}</strong><Icon name="arrow-right-s" size="tag" /></div>
              <div><span>持有最久</span><strong>{data.longestHeld?.name ?? "-"}</strong><Icon name="arrow-right-s" size="tag" /></div>
              <div><span>占比最高分类</span><strong>{data.topCategory?.name ?? "-"}</strong><Icon name="arrow-right-s" size="tag" /></div>
            </div>
          </section>
          <div className="insight-grid">
            <section className="insight-rank-card"><div className="trend-card-title"><h2>日均排行</h2><div className="segmented"><span className="active">最高</span></div></div><div className="rank-summary"><div><span>总日均</span><strong>{currency(data.activeDailyCost)} / 天</strong></div><div><span>平均日均</span><strong>{currency(data.activeDailyCost / Math.max(1, data.shownAssets.length))} / 天</strong></div></div><RankRows assets={data.costRank.slice(0, 5)} value={(asset) => `${currency(dailyCost(asset))} / 天`} /></section>
            <section className="insight-rank-card"><div className="trend-card-title"><h2>最贵资产排行</h2><span className="pill">按金额</span></div><RankRows assets={data.highValueRank.slice(0, 6)} value={(asset) => currency(asset.price)} muted /></section>
            <CategoryCard distribution={data.categoryDistribution} total={data.purchaseTotal} />
            <section className="insight-rank-card"><div className="trend-card-title"><h2>持有时长</h2><span className="pill">本地统计</span></div><div className="rank-summary"><div><span>平均持有</span><strong>{data.averageHoldDays}天</strong></div><div><span>最长持有</span><strong>{data.longestHeld ? daysBetween(data.longestHeld.purchaseDate) : 0}天</strong></div></div><div className="duration-list">{data.holdBuckets.map(([name, count]) => <div key={name}><strong>{name}</strong><span>{count} 件</span></div>)}</div></section>
            <section className="insight-rank-card"><div className="trend-card-title"><h2>维护 / 附加费用</h2><span className="pill">投入排行</span></div>{data.addOnMaintenanceRank.length ? <RankRows assets={data.addOnMaintenanceRank.slice(0, 5)} value={(asset) => currency(asset.value)} muted /> : <div className="empty">暂无维护或附加费用。</div>}</section>
            <section className="insight-rank-card wide"><div className="trend-card-title"><h2>资产保值率</h2><span className="pill">仅已卖出资产</span></div>{data.retentionRank.length ? <RankRows assets={data.retentionRank.slice(0, 5)} value={(asset) => `${asset.value}%`} /> : <div className="empty">暂无已卖出资产，保值率暂不计算。</div>}</section>
          </div>
        </>
      )}
    </section>
  );
}

function RankRows<T extends { id: string; name: string; category?: { name: string } | null; purchaseDate?: string | null }>(
  { assets, value, muted = false }: { assets: T[]; value: (asset: T) => string; muted?: boolean }
) {
  return (
    <div className="rank-list compact">
      {assets.map((asset, index) => (
        <div className="rank-row" key={asset.id}>
          <span className={`rank-index ${muted ? "muted-index" : ""}`}>{index + 1}</span>
          <div><strong>{asset.name}</strong><span>{asset.category?.name ?? `${daysBetween(asset.purchaseDate)} 天`}</span></div>
          <strong>{value(asset)}</strong>
        </div>
      ))}
    </div>
  );
}

function CategoryCard({ distribution, total }: { distribution: { name: string; value: number; color: string }[]; total: number }) {
  return (
    <section className="insight-rank-card wide">
      <div className="trend-card-title"><h2>资产类型分布</h2><div className="segmented"><span className="active">按金额</span></div></div>
      <div className="category-total"><span>总价值</span><strong>{currency(total)}</strong></div>
      <div className="category-segment">{distribution.map((item) => <span key={item.name} style={{ width: `${(item.value / Math.max(1, total)) * 100}%`, background: item.color }} />)}</div>
      <div className="category-breakdown">{distribution.map((item) => <div key={item.name}><i style={{ background: item.color }} /><span>{item.name} {Math.round((item.value / Math.max(1, total)) * 100)}%</span><strong>{currency(item.value)}</strong></div>)}</div>
    </section>
  );
}
