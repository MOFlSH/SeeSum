/**
 * 统计日期范围、粒度与 URL 参数解析（纯函数）
 *
 * 所有函数显式接收 now，禁止在内部调用 new Date() 获取当前时间。
 * 统一使用 UTC 语义处理日期边界，避免时区导致的跨日误差。
 */
import { DAY_MS } from "@/lib/date";
import type {
  ParseFiltersResult,
  StatisticsBucket,
  StatisticsComparison,
  StatisticsFilters,
  StatisticsGranularity,
  StatisticsPreset,
  StatisticsScope,
} from "./types";

const SCOPE_VALUES: StatisticsScope[] = ["overview", "assets", "subscriptions", "games"];
const PRESET_VALUES: StatisticsPreset[] = ["month", "30d", "90d", "year", "all", "custom"];
const COMPARISON_VALUES: StatisticsComparison[] = ["none", "previous", "year-over-year"];

function startOfDayUTC(d: Date): Date {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  x.setUTCMinutes(0, 0, 0);
  return x;
}

function endOfDayUTC(d: Date): Date {
  return new Date(startOfDayUTC(d).getTime() + DAY_MS - 1);
}

function parseISODate(value: string | undefined, field: string): { ok: true; date: Date } | { ok: false; error: string } {
  if (!value) return { ok: false, error: `${field} 缺失` };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { ok: false, error: `${field} 不是有效日期` };
  return { ok: true, date: startOfDayUTC(date) };
}

/** 解析 URL 参数为筛选条件；非法 scope/preset/comparison 回落默认值；custom 范围校验失败返回错误。 */
export function parseStatisticsFilters(
  input: Record<string, string | string[] | undefined>,
  now: Date,
  earliestEventDate?: Date | null,
): ParseFiltersResult {
  const first = (key: string) => {
    const value = input[key];
    return Array.isArray(value) ? value[0] : value;
  };

  const scopeRaw = first("scope");
  const scope: StatisticsScope = SCOPE_VALUES.includes(scopeRaw as StatisticsScope)
    ? (scopeRaw as StatisticsScope)
    : "overview";

  const presetRaw = first("preset");
  const preset: StatisticsPreset = PRESET_VALUES.includes(presetRaw as StatisticsPreset)
    ? (presetRaw as StatisticsPreset)
    : "30d";

  const compareRaw = first("compare");
  const comparison: StatisticsComparison = COMPARISON_VALUES.includes(compareRaw as StatisticsComparison)
    ? (compareRaw as StatisticsComparison)
    : "none";

  const today = startOfDayUTC(now);

  let from: Date;
  let to: Date;

  if (preset === "custom") {
    const fromResult = parseISODate(first("from"), "开始日期");
    if (!fromResult.ok) return fromResult;
    const toResult = parseISODate(first("to"), "结束日期");
    if (!toResult.ok) return toResult;
    from = fromResult.date;
    to = toResult.date;
    if (from.getTime() > to.getTime()) {
      return { ok: false, error: "开始日期不能晚于结束日期" };
    }
    if (to.getTime() > today.getTime()) {
      return { ok: false, error: "结束日期不能晚于今天" };
    }
  } else if (preset === "month") {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    to = today;
  } else if (preset === "30d") {
    to = today;
    from = new Date(to.getTime() - 29 * DAY_MS);
  } else if (preset === "90d") {
    to = today;
    from = new Date(to.getTime() - 89 * DAY_MS);
  } else if (preset === "year") {
    from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    to = today;
  } else {
    // all：从最早事件日期（或较宽的默认）到今天
    from = earliestEventDate ? startOfDayUTC(earliestEventDate) : new Date(today.getTime() - 10 * 365 * DAY_MS);
    to = today;
  }

  return { ok: true, filters: { scope, preset, from, to, comparison } };
}

/** 跨年平移并处理闰日：2/29 平年回退到 2/28 */
function shiftYearsUTC(date: Date, years: number): Date {
  const day = date.getUTCDate();
  const shifted = new Date(date);
  shifted.setUTCFullYear(shifted.getUTCFullYear() + years);
  if (shifted.getUTCDate() !== day) {
    shifted.setUTCDate(0); // 回退到上月最后一天
  }
  return shifted;
}

/** 计算对比周期：previous 为等长紧邻前段，year-over-year 为去年同段；无可比时返回 null。 */
export function comparisonRange(filters: StatisticsFilters): { from: Date; to: Date } | null {
  if (filters.comparison === "none") return null;

  const length = filters.to.getTime() - filters.from.getTime();

  if (filters.comparison === "previous") {
    const to = new Date(filters.from.getTime() - 1);
    const from = new Date(to.getTime() - length);
    return { from, to };
  }

  // year-over-year
  const from = shiftYearsUTC(filters.from, -1);
  const to = shiftYearsUTC(filters.to, -1);
  return { from, to };
}

/** 根据跨度选择聚合粒度 */
export function chooseGranularity(from: Date, to: Date): StatisticsGranularity {
  const spanDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY_MS));
  if (spanDays <= 31) return "day";
  if (spanDays <= 120) return "week";
  if (spanDays <= 400) return "month";
  if (spanDays <= 800) return "quarter";
  return "half-year";
}

function addMonthsUTC(date: Date, months: number): Date {
  const x = new Date(date);
  x.setUTCDate(1);
  x.setUTCHours(0, 0, 0, 0);
  x.setUTCMinutes(0, 0, 0);
  x.setUTCMonth(x.getUTCMonth() + months);
  return x;
}

/** 对齐到粒度起点（第一个桶的起始游标） */
function startOfGranularity(date: Date, granularity: StatisticsGranularity): Date {
  switch (granularity) {
    case "day":
    case "week":
      return startOfDayUTC(date);
    case "month":
      return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    case "quarter": {
      const quarterMonth = Math.floor(date.getUTCMonth() / 3) * 3;
      return new Date(Date.UTC(date.getUTCFullYear(), quarterMonth, 1));
    }
    case "half-year": {
      const halfMonth = date.getUTCMonth() < 6 ? 0 : 6;
      return new Date(Date.UTC(date.getUTCFullYear(), halfMonth, 1));
    }
  }
}

/** 返回下一个桶的起点（exclusive 边界） */
function nextGranularity(date: Date, granularity: StatisticsGranularity): Date {
  switch (granularity) {
    case "day":
      return new Date(startOfDayUTC(date).getTime() + DAY_MS);
    case "week":
      return new Date(startOfDayUTC(date).getTime() + 7 * DAY_MS);
    case "month":
      return addMonthsUTC(date, 1);
    case "quarter":
      return addMonthsUTC(date, 3);
    case "half-year":
      return addMonthsUTC(date, 6);
  }
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function bucketKey(date: Date, granularity: StatisticsGranularity): string {
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  switch (granularity) {
    case "day":
    case "week":
      return `${y}-${m}-${d}`;
    case "month":
      return `${y}-${m}`;
    case "quarter":
      return `${y}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
    case "half-year":
      return `${y}-H${date.getUTCMonth() < 6 ? 1 : 2}`;
  }
}

function bucketLabel(date: Date, granularity: StatisticsGranularity): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  switch (granularity) {
    case "day":
      return `${m}月${d}日`;
    case "week":
      return `${m}月${d}日 起`;
    case "month":
      return `${y}年${m}月`;
    case "quarter":
      return `${y}年 Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
    case "half-year":
      return `${y}年${date.getUTCMonth() < 6 ? "上半年" : "下半年"}`;
  }
}

/** 生成覆盖整个筛选范围的连续时间桶 */
export function buildBuckets(filters: StatisticsFilters): StatisticsBucket[] {
  const granularity = chooseGranularity(filters.from, filters.to);
  const from = startOfDayUTC(filters.from);
  const to = endOfDayUTC(filters.to);
  const buckets: StatisticsBucket[] = [];
  const cursor = startOfGranularity(from, granularity);

  let guard = 0;
  while (cursor.getTime() <= to.getTime() && guard < 10000) {
    const next = nextGranularity(cursor, granularity);
    const bucketTo = new Date(Math.min(next.getTime() - 1, to.getTime()));
    buckets.push({
      key: bucketKey(cursor, granularity),
      from: new Date(Math.max(cursor.getTime(), from.getTime())),
      to: bucketTo,
      label: bucketLabel(cursor, granularity),
    });
    cursor.setTime(next.getTime());
    guard++;
  }

  return buckets;
}
