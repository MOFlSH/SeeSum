import type { RankingItem } from "@/lib/statistics/types";

function formatRankValue(item: RankingItem) {
  if (item.valueLabel) return item.valueLabel;
  if (item.value === 0 && item.unit === "currency" && item.key === item.title) return "";
  switch (item.unit) {
    case "currency":
    case "currency-per-day":
    case "currency-per-hour":
      return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(item.value);
    case "percent":
      return `${Math.round(item.value * 10000) / 100}%`;
    case "count":
      return `${Math.round(item.value)} 件`;
    case "hours":
      return `${Number(item.value.toFixed(1))} 小时`;
  }
}

function rankUnitSuffix(item: RankingItem) {
  switch (item.unit) {
    case "currency-per-day": return " / 天";
    case "currency-per-hour": return " / 小时";
    default: return "";
  }
}

export function StatisticsRankList({ title, items }: { title: string; items: RankingItem[] }) {
  if (items.length === 0) return null;
  // 首条为分组标题项（value 通常是 0 或汇总值），仅渲染明细行
  const rows = items.length > 1 ? items.slice(1) : items;
  return (
    <section className="statistics-rank-card card">
      <div className="statistics-rank-card-head">
        <h2>{title}</h2>
      </div>
      {rows.length === 0 ? (
        <div className="statistics-empty">暂无数据。</div>
      ) : (
        <div className="rank-list compact">
          {rows.map((item, index) => (
            <a className="rank-row" key={item.key} href={item.href}>
              <span className="rank-index">{index + 1}</span>
              <div>
                <strong>{item.title}</strong>
                {item.subtitle && <span>{item.subtitle}</span>}
              </div>
              <strong>
                {formatRankValue(item)}
                <span className="statistics-rank-unit">{rankUnitSuffix(item)}</span>
              </strong>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
