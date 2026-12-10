"use client";

import { SlidingPills } from "@/components/sliding-pills";
import { useMemo, useState } from "react";
import {
  CashFlowBarChart,
  StatisticsAreaChart,
  StatisticsBarChart,
  StatisticsPieChart,
  StatusCountAreaChart,
  type StatisticsUnit,
} from "@/components/charts";
import type { DistributionItem, DomainStatistics, RankingItem, SeriesPoint, StatisticsReport } from "@/lib/statistics/types";
import { StatisticsChartCard } from "./statistics-chart-card";
import { StatisticsDataQuality } from "./statistics-data-quality";
import { StatisticsKpiGrid } from "./statistics-kpi-grid";
import { StatisticsRankList } from "./statistics-rank-list";

function toChartData(points: SeriesPoint[] | undefined): { name: string; value: number }[] {
  return (points ?? []).map((point) => ({ name: point.label, value: point.values["value"] ?? 0 }));
}

function toStatusChartData(points: SeriesPoint[] | undefined): { name: string; active: number; retired: number; sold: number; lost: number }[] {
  return (points ?? []).map((point) => ({
    name: point.label,
    active: point.values["ACTIVE"] ?? 0,
    retired: point.values["RETIRED"] ?? 0,
    sold: point.values["SOLD"] ?? 0,
    lost: point.values["LOST"] ?? 0,
  }));
}

function groupRankings(rankings: RankingItem[]): { title: string; items: RankingItem[] }[] {
  // 排行数据按「header 项 + 紧随其后的明细项」排列，明细 key 以 header key 加 "-" 开头
  const groups: { title: string; items: RankingItem[] }[] = [];
  let headerKey: string | null = null;
  for (const item of rankings) {
    if (headerKey && item.key.startsWith(`${headerKey}-`)) {
      groups[groups.length - 1].items.push(item);
    } else {
      headerKey = item.key;
      groups.push({ title: item.title, items: [item] });
    }
  }
  return groups.map((group) => ({ ...group, items: group.items.slice(0, 6) }));
}

function TrendSwitcher({ options, active, onChange }: { options: { key: string; label: string }[]; active: string; onChange: (key: string) => void }) {
  return (
    <SlidingPills className="statistics-trend-switcher" tone="solid" role="group" aria-label="趋势切换">
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={active === option.key}
          className={active === option.key ? "active" : ""}
          onClick={() => onChange(option.key)}
        >
          {option.label}
        </button>
      ))}
    </SlidingPills>
  );
}

function DistributionPie({ distributions, prefix, unit }: { distributions: DistributionItem[]; prefix: string; unit: StatisticsUnit }) {
  const items = useMemo(
    () => distributions.filter((d) => d.key.startsWith(prefix)).slice(0, 6)
      .map((d) => ({ name: d.label ?? d.name, value: d.value, color: d.color, href: d.href })),
    [distributions, prefix],
  );
  if (items.length === 0) return null;
  return <StatisticsPieChart data={items} unit={unit} />;
}

function AssetsDomain({ domain }: { domain: DomainStatistics }) {
  const trends = domain.trends;
  const options = [
    { key: "held-total", label: "持有总投入" },
    { key: "new-invested", label: "期间新增" },
    { key: "active-daily-cost", label: "在用日均成本" },
    { key: "status-count", label: "状态数量" },
  ];
  const [activeTrend, setActiveTrend] = useState(options[0].key);
  const rankGroups = useMemo(() => groupRankings(domain.rankings), [domain.rankings]);

  return (
    <>
      <StatisticsKpiGrid metrics={domain.metrics} />
      <StatisticsDataQuality issues={domain.quality} />
      <StatisticsChartCard
        title="实物资产趋势"
        note={options.find((o) => o.key === activeTrend)?.label}
        empty={(trends[activeTrend] ?? []).length === 0}
      >
        <TrendSwitcher options={options} active={activeTrend} onChange={setActiveTrend} />
        {activeTrend === "status-count" ? (
          <StatusCountAreaChart data={toStatusChartData(trends["status-count"])} />
        ) : activeTrend === "new-invested" ? (
          <StatisticsBarChart data={toChartData(trends["new-invested"])} unit="currency" name="新增投入" />
        ) : activeTrend === "active-daily-cost" ? (
          <StatisticsAreaChart data={toChartData(trends["active-daily-cost"])} unit="currency-per-day" name="日均成本" />
        ) : (
          <StatisticsAreaChart data={toChartData(trends["held-total"])} unit="currency" name="持有总投入" />
        )}
      </StatisticsChartCard>
      <div className="statistics-grid-2">
        <StatisticsChartCard title="分类分布" note="当前持有总投入">
          <DistributionPie distributions={domain.distributions} prefix="category-" unit="currency" />
        </StatisticsChartCard>
        <StatisticsChartCard title="位置分布" note="当前持有总投入">
          <DistributionPie distributions={domain.distributions} prefix="location-" unit="currency" />
        </StatisticsChartCard>
      </div>
      <div className="statistics-grid-2">
        {rankGroups.map((group) => (
          <StatisticsRankList key={group.title} title={group.title} items={group.items} />
        ))}
      </div>
    </>
  );
}

function SubscriptionsDomain({ domain }: { domain: DomainStatistics }) {
  const rankGroups = useMemo(() => groupRankings(domain.rankings), [domain.rankings]);
  return (
    <>
      <StatisticsKpiGrid metrics={domain.metrics} />
      <StatisticsDataQuality issues={domain.quality} />
      <StatisticsChartCard title="实际支付趋势" note="仅 paid 账单" empty={(domain.trends["actual-paid"] ?? []).length === 0}>
        <StatisticsBarChart data={toChartData(domain.trends["actual-paid"])} unit="currency" name="实际支付" />
      </StatisticsChartCard>
      <div className="statistics-grid-2">
        <StatisticsChartCard title="计费周期分布" note="活跃订阅">
          <DistributionPie distributions={domain.distributions} prefix="cycle-" unit="count" />
        </StatisticsChartCard>
        <StatisticsChartCard title="订阅来源分布" note="活跃订阅">
          <DistributionPie distributions={domain.distributions} prefix="source-" unit="count" />
        </StatisticsChartCard>
      </div>
      <div className="statistics-grid-2">
        {rankGroups.map((group) => (
          <StatisticsRankList key={group.title} title={group.title} items={group.items} />
        ))}
      </div>
    </>
  );
}

function GamesDomain({ domain }: { domain: DomainStatistics }) {
  const rankGroups = useMemo(() => groupRankings(domain.rankings), [domain.rankings]);
  return (
    <>
      <StatisticsKpiGrid metrics={domain.metrics} />
      <StatisticsDataQuality issues={domain.quality} />
      <StatisticsChartCard title="游戏现金流" note="购入 / 追加消费 / 回收 / 净支出" empty={(domain.trends["cash-flow"] ?? []).length === 0}>
        <CashFlowBarChart data={(domain.trends["cash-flow"] ?? []).map((point) => ({
          name: point.label,
          purchase: point.values["purchase"] ?? 0,
          addon: point.values["addon"] ?? 0,
          recovery: point.values["recovery"] ?? 0,
          net: point.values["net"] ?? 0,
        }))} />
      </StatisticsChartCard>
      <div className="statistics-grid-2">
        <StatisticsChartCard title="平台分布" note="按当前版本数 / 累计投入">
          <DistributionPie distributions={domain.distributions} prefix="platform-count-" unit="count" />
        </StatisticsChartCard>
        <StatisticsChartCard title="载体分布" note="按当前版本数 / 累计投入">
          <DistributionPie distributions={domain.distributions} prefix="media-count-" unit="count" />
        </StatisticsChartCard>
      </div>
      <div className="statistics-grid-2">
        <StatisticsChartCard title="获得方式分布" note="按版本数">
          <DistributionPie distributions={domain.distributions} prefix="acquisition-count-" unit="count" />
        </StatisticsChartCard>
        <StatisticsChartCard title="游玩状态分布" note="按游戏档案数">
          <DistributionPie distributions={domain.distributions} prefix="play-status-" unit="count" />
        </StatisticsChartCard>
      </div>
      <div className="statistics-grid-2">
        <StatisticsChartCard title="评分区间分布" note="按档案数 / 累计投入">
          <DistributionPie distributions={domain.distributions} prefix="rating-band-count-" unit="count" />
        </StatisticsChartCard>
        <StatisticsChartCard title="类型分布" note="按档案数（多类型会重复计入）">
          <DistributionPie distributions={domain.distributions} prefix="genre-count-" unit="count" />
        </StatisticsChartCard>
      </div>
      <div className="statistics-grid-2">
        {rankGroups.map((group) => (
          <StatisticsRankList key={group.title} title={group.title} items={group.items} />
        ))}
      </div>
    </>
  );
}

function OverviewDomain({ report }: { report: StatisticsReport }) {
  const overview = report.overview!;
  const pick = (domain: DomainStatistics, key: string) => domain.metrics.find((m) => m.key === key);
  const domainCards = [
    {
      key: "assets",
      title: "实物资产",
      href: "/insights?scope=assets",
      primary: pick(overview.assets, "current-held-purchase"),
      secondary: pick(overview.assets, "current-held-total"),
      rows: [
        { label: "期间新增投入", value: pick(overview.assets, "period-new-invested")?.value ?? null, unit: "currency" },
        { label: "当前持有件数", value: pick(overview.assets, "held-count")?.value ?? null, unit: "count" },
        { label: "在用日均成本", value: pick(overview.assets, "active-daily-cost")?.value ?? null, unit: "currency-per-day" },
      ],
    },
    {
      key: "subscriptions",
      title: "订阅服务",
      href: "/insights?scope=subscriptions",
      primary: pick(overview.subscriptions, "monthly-estimate"),
      secondary: pick(overview.subscriptions, "annual-estimate"),
      rows: [
        { label: "期间实际支付", value: pick(overview.subscriptions, "period-actual-paid")?.value ?? null, unit: "currency" },
        { label: "活跃周期订阅数", value: pick(overview.subscriptions, "active-count")?.value ?? null, unit: "count" },
        { label: "30 天内待续费", value: pick(overview.subscriptions, "renewals-soon-count")?.value ?? null, unit: "count" },
      ],
    },
    {
      key: "games",
      title: "游戏库",
      href: "/insights?scope=games",
      primary: pick(overview.games, "total-invested"),
      secondary: pick(overview.games, "real-cost"),
      rows: [
        { label: "期间净支出", value: pick(overview.games, "period-net-spend")?.value ?? null, unit: "currency" },
        { label: "当前收藏数", value: pick(overview.games, "current-collection-count")?.value ?? null, unit: "count" },
        { label: "当前持有投入", value: pick(overview.games, "current-invested")?.value ?? null, unit: "currency" },
      ],
    },
  ];

  function formatCell(value: number | null, unit: string) {
    if (value === null) return "-";
    if (unit === "count") return `${Math.round(value)} 件`;
    if (unit === "currency-per-hour") return `${new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(value)} / 小时`;
    if (unit === "currency-per-day") return `${new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(value)} / 天`;
    return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(value);
  }

  return (
    <>
      <div className="statistics-domain-overview">
        {domainCards.map((card) => (
          <a className="statistics-domain-card card" href={card.href} key={card.key}>
            <span className="statistics-domain-card-title">{card.title}</span>
            <strong className="statistics-domain-card-primary">{formatCell(card.primary?.value ?? null, "currency")}</strong>
            <span className="statistics-domain-card-secondary">
              {card.secondary ? `${card.secondary.label} ${formatCell(card.secondary.value, "currency")}` : "-"}
            </span>
            <div className="statistics-domain-card-rows">
              {card.rows.map((row) => (
                <div key={row.label}>
                  <span>{row.label}</span>
                  <strong>{formatCell(row.value, row.unit)}</strong>
                </div>
              ))}
            </div>
          </a>
        ))}
      </div>
      <StatisticsDataQuality issues={[...overview.assets.quality, ...overview.subscriptions.quality, ...overview.games.quality]} />
    </>
  );
}

export function StatisticsContent({ report }: { report: StatisticsReport }) {
  if (report.meta.scope === "overview" && report.overview) {
    return <OverviewDomain report={report} />;
  }
  if (!report.domain) return <div className="statistics-empty">当前统计不可用。</div>;
  if (report.domain.error) {
    return (
      <div className="card statistics-domain-error">
        <p>{report.domain.error}</p>
        <a className="btn small" href="/insights">重新加载</a>
      </div>
    );
  }
  if (report.meta.scope === "assets") return <AssetsDomain domain={report.domain} />;
  if (report.meta.scope === "subscriptions") return <SubscriptionsDomain domain={report.domain} />;
  return <GamesDomain domain={report.domain} />;
}
