"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { currency } from "@/lib/format";

const colors = [
  "var(--chart-category-1)",
  "var(--chart-category-2)",
  "var(--chart-category-3)",
  "var(--chart-category-4)",
  "var(--chart-category-5)",
  "var(--chart-category-6)"
];
const tooltipStyle = {
  border: "1px solid var(--control-line)",
  borderRadius: 16,
  boxShadow: "var(--control-shadow)",
  background: "var(--surface)",
  color: "var(--text)"
};
const tooltipTextStyle = {
  color: "var(--text)",
  fontWeight: 500
};
const tooltipLabelStyle = {
  color: "var(--muted)",
  fontWeight: 500
};
const tooltipWrapperStyle = {
  outline: "none"
};
const gridStroke = "var(--line)";
const axisTick = { fill: "var(--weak)", fontSize: 12 };
const primaryChartColor = "var(--chart-primary)";
const strongChartColor = "var(--chart-primary-strong)";

type LegendEntry = { value?: string; color?: string; dataKey?: string; payload?: { href?: string } };

/**
 * Recharts 默认把 series 颜色内联到图例文字上，主题分类色当字色会低于 AA。
 * 这里只保留色块用系列色，文字统一走 --muted。
 */
function MutedLegend({ payload, vertical = false }: { payload?: LegendEntry[]; vertical?: boolean }) {
  if (!payload?.length) return null;
  return (
    <ul className={`seesum-chart-legend${vertical ? " is-vertical" : ""}`}>
      {payload.map((entry, index) => {
        // 分布数据带 href 时，图例就是跳转到对应列表筛选的入口。
        const href = entry.payload?.href;
        const content = (
          <>
            <span className="seesum-chart-legend-swatch" style={{ background: entry.color }} />
            <span className="seesum-chart-legend-text">{entry.value}</span>
          </>
        );
        return (
          <li key={`${entry.dataKey ?? entry.value}-${index}`}>
            {href
              ? <a className="seesum-chart-legend-link" href={href} title="在列表中查看对应记录">{content}</a>
              : content}
          </li>
        );
      })}
    </ul>
  );
}

function compactNumber(value: number) {
  if (Math.abs(value) >= 10000) return `${Number((value / 10000).toFixed(1))}w`;
  if (Math.abs(value) >= 1000) return `${Number((value / 1000).toFixed(1))}k`;
  return `${value}`;
}

function currencyTooltip(value: number | string, name?: string | number) {
  const label = name === "value" ? "金额" : name;
  return [currency(Number(value)), label];
}

export function ValueTrend({ data }: { data: { name: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={248}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 18, bottom: 0 }}>
        <defs>
          <linearGradient id="valueTrendWash" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={primaryChartColor} stopOpacity={0.34} />
            <stop offset="100%" stopColor={primaryChartColor} stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={gridStroke} strokeDasharray="4 8" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} minTickGap={40} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Area type="monotone" dataKey="value" stroke={strongChartColor} strokeWidth={3} fill="url(#valueTrendWash)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function SoftAreaChart({ data, dataKey = "value", height = 280 }: { data: Record<string, string | number>[]; dataKey?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 12, right: 12, left: 18, bottom: 0 }}>
        <defs>
          <linearGradient id={`softArea-${dataKey}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={primaryChartColor} stopOpacity={0.3} />
            <stop offset="100%" stopColor={primaryChartColor} stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Area type="monotone" dataKey={dataKey} stroke={strongChartColor} strokeWidth={3} fill={`url(#softArea-${dataKey})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function SoftBarChart({ data, dataKey = "value", height = 260 }: { data: Record<string, string | number>[]; dataKey?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 12, right: 12, left: 18, bottom: 0 }}>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Bar dataKey={dataKey} fill={primaryChartColor} radius={[12, 12, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StackedStatusChart({ data }: { data: Record<string, string | number>[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={{ top: 16, right: 12, left: 18, bottom: 0 }}>
        <defs>
          <linearGradient id="activeStatus" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={primaryChartColor} stopOpacity={0.36} />
            <stop offset="100%" stopColor={primaryChartColor} stopOpacity={0.08} />
          </linearGradient>
          <linearGradient id="retiredStatus" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--status-retired)" stopOpacity={0.42} />
            <stop offset="100%" stopColor="var(--status-retired)" stopOpacity={0.08} />
          </linearGradient>
          <linearGradient id="soldStatus" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--status-sold)" stopOpacity={0.42} />
            <stop offset="100%" stopColor="var(--status-sold)" stopOpacity={0.08} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Legend iconType="circle" content={<MutedLegend />} wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
        <Area type="monotone" dataKey="active" name="服役中" stackId="status" stroke={strongChartColor} strokeWidth={3} fill="url(#activeStatus)" />
        <Area type="monotone" dataKey="retired" name="已退役" stackId="status" stroke="var(--status-retired)" strokeWidth={3} fill="url(#retiredStatus)" />
        <Area type="monotone" dataKey="sold" name="已卖出" stackId="status" stroke="var(--status-sold)" strokeWidth={3} fill="url(#soldStatus)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function CategoryPie({ data }: { data: { name: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={248}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={4} stroke="var(--surface)" strokeWidth={6}>
          {data.map((_, index) => <Cell key={index} fill={colors[index % colors.length]} />)}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Legend verticalAlign="middle" align="right" layout="vertical" iconSize={8} content={<MutedLegend vertical />} wrapperStyle={{ fontSize: 12, paddingLeft: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function RankBar({ data }: { data: { name: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 24 }}>
        <CartesianGrid stroke={gridStroke} strokeDasharray="4 8" />
        <XAxis type="number" hide />
        <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} width={96} tick={axisTick} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Bar dataKey="value" fill={primaryChartColor} radius={[0, 10, 10, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ===================== 统计页专用图表 ===================== */

export type StatisticsUnit = "currency" | "count" | "hours" | "percent" | "currency-per-day" | "currency-per-hour";

const unitSuffix: Record<StatisticsUnit, string> = {
  currency: "",
  count: " 件",
  hours: " 小时",
  percent: "%",
  "currency-per-day": " / 天",
  "currency-per-hour": " / 小时"
};

function formatUnitValue(value: number, unit: StatisticsUnit) {
  switch (unit) {
    case "currency":
      return currency(value);
    case "count":
      return `${Math.round(value)}${unitSuffix.count}`;
    case "hours":
      return `${Number(value.toFixed(1))}${unitSuffix.hours}`;
    case "percent":
      return `${Math.round(value * 10000) / 100}${unitSuffix.percent}`;
    case "currency-per-day":
      return `${currency(value)}${unitSuffix["currency-per-day"]}`;
    case "currency-per-hour":
      return `${currency(value)}${unitSuffix["currency-per-hour"]}`;
  }
}

function unitTooltip(unit: StatisticsUnit) {
  return (value: number | string, name?: string | number) => {
    const label = typeof name === "string" ? name : "数值";
    return [formatUnitValue(Number(value), unit), label] as [string, string];
  };
}

/** 单系列面积图：按 unit 格式化 tooltip 与轴标签 */
export function StatisticsAreaChart({
  data,
  height = 280,
  unit = "currency",
  name = "数值",
}: {
  data: { name: string; value: number }[];
  height?: number;
  unit?: StatisticsUnit;
  name?: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 12, right: 12, left: 18, bottom: 0 }}>
        <defs>
          <linearGradient id={`statsArea-${unit}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={primaryChartColor} stopOpacity={0.3} />
            <stop offset="100%" stopColor={primaryChartColor} stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} minTickGap={32} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={unitTooltip(unit)} />
        <Area type="monotone" dataKey="value" name={name} stroke={strongChartColor} strokeWidth={3} fill={`url(#statsArea-${unit})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** 单系列柱状图 */
export function StatisticsBarChart({
  data,
  height = 260,
  unit = "currency",
  name = "数值",
}: {
  data: { name: string; value: number }[];
  height?: number;
  unit?: StatisticsUnit;
  name?: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 12, right: 12, left: 18, bottom: 0 }}>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} minTickGap={32} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={unitTooltip(unit)} />
        <Bar dataKey="value" name={name} fill={primaryChartColor} radius={[12, 12, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** 状态件数堆叠面积图：使用语义色，含 LOST 系列，单位为件数 */
export function StatusCountAreaChart({
  data,
  height = 280,
}: {
  data: { name: string; active: number; retired: number; sold: number; lost: number }[];
  height?: number;
}) {
  const statusColors = {
    active: "var(--status-active)",
    retired: "var(--status-retired)",
    sold: "var(--status-sold)",
    lost: "var(--status-lost)"
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 16, right: 12, left: 18, bottom: 0 }}>
        <defs>
          {(["active", "retired", "sold", "lost"] as const).map((key) => (
            <linearGradient key={key} id={`status-${key}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={statusColors[key]} stopOpacity={0.42} />
              <stop offset="100%" stopColor={statusColors[key]} stopOpacity={0.08} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} minTickGap={32} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={48} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={(value, name) => [`${Math.round(Number(value))} 件`, name]} />
        <Legend iconType="circle" content={<MutedLegend />} wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
        <Area type="monotone" dataKey="active" name="服役中" stackId="status" stroke={statusColors.active} strokeWidth={2.5} fill="url(#status-active)" />
        <Area type="monotone" dataKey="retired" name="已退役" stackId="status" stroke={statusColors.retired} strokeWidth={2.5} fill="url(#status-retired)" />
        <Area type="monotone" dataKey="sold" name="已卖出" stackId="status" stroke={statusColors.sold} strokeWidth={2.5} fill="url(#status-sold)" />
        <Area type="monotone" dataKey="lost" name="丢失" stackId="status" stroke={statusColors.lost} strokeWidth={2.5} fill="url(#status-lost)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** 分布环图：颜色来自主题语义变量 */
export function StatisticsPieChart({
  data,
  height = 248,
  unit = "currency",
}: {
  data: { name: string; value: number; color?: string; href?: string }[];
  height?: number;
  unit?: StatisticsUnit;
}) {
  const chartData = data.map((item, index) => ({ ...item, fill: item.color ?? colors[index % colors.length] }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={4} stroke="var(--surface)" strokeWidth={6}>
          {chartData.map((item, index) => <Cell key={index} fill={item.fill} />)}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={unitTooltip(unit)} />
        <Legend verticalAlign="middle" align="right" layout="vertical" iconSize={8} content={<MutedLegend vertical />} wrapperStyle={{ fontSize: 12, paddingLeft: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}


/** 游戏现金流分组柱状图：购入 / 追加消费 / 回收 / 净支出，使用语义分类色 */
export function CashFlowBarChart({
  data,
  height = 280,
}: {
  data: { name: string; purchase: number; addon: number; recovery: number; net: number }[];
  height?: number;
}) {
  const legendColors: Record<string, string> = {
    purchase: "var(--chart-category-1)",
    addon: "var(--chart-category-2)",
    recovery: "var(--chart-category-3)",
    net: "var(--chart-category-4)",
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 12, right: 12, left: 18, bottom: 0 }}>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} minTickGap={32} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Legend iconType="circle" content={<MutedLegend />} wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
        <Bar dataKey="purchase" name="购入" fill={legendColors.purchase} radius={[4, 4, 0, 0]} />
        <Bar dataKey="addon" name="追加消费" fill={legendColors.addon} radius={[4, 4, 0, 0]} />
        <Bar dataKey="recovery" name="回收" fill={legendColors.recovery} radius={[4, 4, 0, 0]} />
        <Bar dataKey="net" name="净支出" fill={legendColors.net} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
