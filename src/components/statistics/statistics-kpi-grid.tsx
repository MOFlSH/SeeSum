import type { MetricValue } from "@/lib/statistics/types";

function formatMetricValue(metric: MetricValue) {
  if (metric.value === null) return "-";
  switch (metric.unit) {
    case "currency":
      return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(metric.value);
    case "count":
      return `${Math.round(metric.value)}`;
    case "hours":
      return `${Number(metric.value.toFixed(1))}`;
    case "percent":
      return `${Math.round(metric.value * 10000) / 100}%`;
    case "currency-per-day":
      return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(metric.value);
    case "currency-per-hour":
      return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(metric.value);
  }
}

function metricUnitSuffix(metric: MetricValue) {
  switch (metric.unit) {
    case "count": return "件";
    case "hours": return "小时";
    case "currency-per-day": return "/ 天";
    case "currency-per-hour": return "/ 小时";
    default: return "";
  }
}

export function StatisticsKpiGrid({ metrics }: { metrics: MetricValue[] }) {
  if (metrics.length === 0) return null;
  return (
    <div className="statistics-kpi-grid">
      {metrics.map((metric) => (
        <div className="statistics-kpi-card card" key={metric.key}>
          <span className="statistics-kpi-label">
            {metric.label}
            {metric.basis === "estimate" && <em className="statistics-kpi-badge">估算</em>}
            {metric.basis === "period" && <em className="statistics-kpi-badge">期间</em>}
          </span>
          <strong className="statistics-kpi-value">
            {formatMetricValue(metric)}
            <span className="statistics-kpi-unit">{metricUnitSuffix(metric)}</span>
          </strong>
          <span className="statistics-kpi-note">
            {metric.basis === "snapshot" && metric.asOf ? `截至 ${metric.asOf}` : metric.basis === "period" ? "区间内发生" : metric.basis === "cumulative" ? "累计" : metric.asOf ? `当前折算 · ${metric.asOf}` : "按周期估算"}
          </span>
        </div>
      ))}
    </div>
  );
}
