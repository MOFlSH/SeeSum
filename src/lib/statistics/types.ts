/**
 * 统计领域核心类型契约
 *
 * 页面层不得直接依赖 Prisma 类型；服务端将行数据转换为这些 DTO 后交给客户端。
 * `StatisticsReport` 不允许出现 grandTotal / combinedTotal 等跨域合计字段。
 */

export type StatisticsScope = "overview" | "assets" | "subscriptions" | "games";
export type StatisticsPreset = "month" | "30d" | "90d" | "year" | "all" | "custom";
export type StatisticsComparison = "none" | "previous" | "year-over-year";
export type StatisticsGranularity = "day" | "week" | "month" | "quarter" | "half-year";

export type StatisticsFilters = {
  scope: StatisticsScope;
  preset: StatisticsPreset;
  from: Date;
  to: Date;
  comparison: StatisticsComparison;
};

export type MetricValue = {
  key: string;
  label: string;
  value: number | null;
  unit: "currency" | "count" | "hours" | "percent" | "currency-per-day" | "currency-per-hour";
  basis: "snapshot" | "period" | "cumulative" | "estimate";
  asOf?: string;
  comparison?: { absolute: number; percent: number | null; message?: string };
};

export type SeriesPoint = {
  key: string;
  label: string;
  from: string;
  to: string;
  values: Record<string, number>;
};

export type DataQualityIssue = {
  code: string;
  domain: "assets" | "subscriptions" | "games";
  count: number;
  message: string;
  href?: string;
};

export type DistributionItem = {
  key: string;
  name: string;
  /** 图表展示名；枚举值优先使用中文标签，保留 name 作为原始筛选值。 */
  label?: string;
  value: number;
  count?: number;
  color?: string;
  href?: string;
};

export type RankingItem = {
  valueLabel?: string;
  key: string;
  title: string;
  value: number;
  unit: MetricValue["unit"];
  subtitle?: string;
  href: string;
};

export type DomainStatistics = {
  metrics: MetricValue[];
  trends: Record<string, SeriesPoint[]>;
  distributions: DistributionItem[];
  rankings: RankingItem[];
  quality: DataQualityIssue[];
  /** 领域聚合失败时的可展示错误状态（不泄露内部细节） */
  error?: string;
};

export type StatisticsReport = {
  meta: {
    generatedAt: string;
    scope: StatisticsScope;
    preset: StatisticsPreset;
    from: string;
    to: string;
    granularity: StatisticsGranularity;
    comparison: StatisticsComparison;
  };
  overview?: {
    assets: DomainStatistics;
    subscriptions: DomainStatistics;
    games: DomainStatistics;
  };
  domain?: DomainStatistics;
};

/** 范围解析结果：合法筛选或明确校验错误 */
export type ParseFiltersResult =
  | { ok: true; filters: StatisticsFilters }
  | { ok: false; error: string };

/** 时间桶 */
export type StatisticsBucket = {
  key: string;
  from: Date;
  to: Date;
  label: string;
};
