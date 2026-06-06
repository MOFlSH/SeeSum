"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { currency } from "@/lib/format";

const colors = ["#5b7053", "#bd7a5c", "#5c868d", "#b89047", "#6e728c", "#877f62"];
const tooltipStyle = {
  border: "1px solid rgba(28, 58, 19, 0.08)",
  borderRadius: 16,
  boxShadow: "0 14px 34px rgba(28, 58, 19, 0.08)",
  background: "#fffffb",
  color: "#1f271c"
};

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
            <stop offset="0%" stopColor="#8fa889" stopOpacity={0.34} />
            <stop offset="100%" stopColor="#8fa889" stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(28, 58, 19, 0.07)" strokeDasharray="4 8" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#8a927f", fontSize: 12 }} minTickGap={40} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: "#8a927f", fontSize: 12 }} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} formatter={currencyTooltip} />
        <Area type="monotone" dataKey="value" stroke="#6f8f62" strokeWidth={3} fill="url(#valueTrendWash)" />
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
            <stop offset="0%" stopColor="#7fa36f" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#7fa36f" stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(31, 59, 25, 0.07)" strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#9ea594", fontSize: 12 }} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: "#9ea594", fontSize: 12 }} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} formatter={currencyTooltip} />
        <Area type="monotone" dataKey={dataKey} stroke="#6f8f62" strokeWidth={3} fill={`url(#softArea-${dataKey})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function SoftBarChart({ data, dataKey = "value", height = 260 }: { data: Record<string, string | number>[]; dataKey?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 12, right: 12, left: 18, bottom: 0 }}>
        <CartesianGrid stroke="rgba(31, 59, 25, 0.07)" strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#9ea594", fontSize: 12 }} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: "#9ea594", fontSize: 12 }} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} formatter={currencyTooltip} />
        <Bar dataKey={dataKey} fill="#7fa36f" radius={[12, 12, 0, 0]} />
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
            <stop offset="0%" stopColor="#7fa36f" stopOpacity={0.36} />
            <stop offset="100%" stopColor="#7fa36f" stopOpacity={0.08} />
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
        <CartesianGrid stroke="rgba(31, 59, 25, 0.07)" strokeDasharray="5 9" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#9ea594", fontSize: 12 }} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: "#9ea594", fontSize: 12 }} tickFormatter={(value) => compactNumber(Number(value))} width={64} />
        <Tooltip contentStyle={tooltipStyle} formatter={currencyTooltip} />
        <Legend iconType="circle" wrapperStyle={{ color: "#737a6d", fontSize: 12 }} />
        <Area type="monotone" dataKey="active" name="服役中" stackId="status" stroke="#6f8f62" strokeWidth={3} fill="url(#activeStatus)" />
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
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={4}>
          {data.map((_, index) => <Cell key={index} fill={colors[index % colors.length]} />)}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} formatter={currencyTooltip} />
        <Legend verticalAlign="middle" align="right" layout="vertical" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#6f7669", paddingLeft: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function RankBar({ data }: { data: { name: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 24 }}>
        <CartesianGrid stroke="rgba(28, 58, 19, 0.07)" strokeDasharray="4 8" />
        <XAxis type="number" hide />
        <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} width={96} />
        <Tooltip formatter={currencyTooltip} />
        <Bar dataKey="value" fill="#8fa889" radius={[0, 10, 10, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
