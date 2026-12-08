import type { DataQualityIssue } from "@/lib/statistics/types";

export function StatisticsDataQuality({ issues }: { issues: DataQualityIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <div className="statistics-data-quality" role="status">
      <span className="statistics-data-quality-title">数据完整度提示</span>
      <ul>
        {issues.map((issue) => (
          <li key={`${issue.domain}-${issue.code}`}>
            {issue.message}
            {issue.href && <a href={issue.href}>查看</a>}
          </li>
        ))}
      </ul>
    </div>
  );
}
