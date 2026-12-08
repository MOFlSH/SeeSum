import type { ReactNode } from "react";

export function StatisticsChartCard({
  title,
  note,
  empty = false,
  children,
}: {
  title: string;
  note?: string;
  empty?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="statistics-chart-card card">
      <div className="statistics-chart-card-head">
        <h2>{title}</h2>
        {note && <span className="pill">{note}</span>}
      </div>
      {empty ? <div className="statistics-empty">当前范围暂无数据。</div> : children}
    </section>
  );
}
