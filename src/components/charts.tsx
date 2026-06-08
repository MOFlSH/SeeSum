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
            <stop offset="0%" stopColor="#f0c94b" stopOpacity={0.42} />
            <stop offset="100%" stopColor="#f0c94b" stopOpacity={0.08} />
          </linearGradient>
          <linearGradient id="soldStatus" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#a8aaa6" stopOpacity={0.42} />
            <stop offset="100%" stopColor="#a8aaa6" stopOpacity={0.08} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={gridStroke} strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} />
        <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Legend iconType="circle" wrapperStyle={{ color: "var(--muted)", fontSize: 12 }} />
        <Area type="monotone" dataKey="active" name="服役中" stackId="status" stroke={strongChartColor} strokeWidth={3} fill="url(#activeStatus)" />
        <Area type="monotone" dataKey="retired" name="已退役" stackId="status" stroke="#f0c94b" strokeWidth={3} fill="url(#retiredStatus)" />
        <Area type="monotone" dataKey="sold" name="已卖出" stackId="status" stroke="#a8aaa6" strokeWidth={3} fill="url(#soldStatus)" />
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
        <Legend verticalAlign="middle" align="right" layout="vertical" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--muted)", paddingLeft: 12 }} />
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
        <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} width={96} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipLabelStyle} wrapperStyle={tooltipWrapperStyle} formatter={currencyTooltip} />
        <Bar dataKey="value" fill={primaryChartColor} radius={[0, 10, 10, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
