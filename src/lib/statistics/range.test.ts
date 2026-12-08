import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStatisticsFilters, comparisonRange, chooseGranularity, buildBuckets } from "./range";
import type { StatisticsFilters } from "./types";

const NOW = new Date("2026-03-31T00:00:00.000Z");

function ok(
  input: Record<string, string | string[] | undefined>,
  earliest?: Date,
): StatisticsFilters {
  const result = parseStatisticsFilters(input, NOW, earliest);
  if (result.ok === false) {
    throw new Error(`expected ok, got error: ${result.error}`);
  }
  return result.filters;
}

function iso(day: string) {
  return new Date(`${day}T00:00:00.000Z`);
}

function sameDay(a: Date, b: Date) {
  return a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
}

test("本月范围从月初到今天", () => {
  const filters = ok({ preset: "month" });
  assert.equal(filters.preset, "month");
  assert.equal(sameDay(filters.from, iso("2026-03-01")), true);
  assert.equal(sameDay(filters.to, NOW), true);
});

test("30d 范围包含结束日共 30 个自然日", () => {
  const filters = ok({ preset: "30d" });
  const days = Math.round((filters.to.getTime() - filters.from.getTime()) / 86400000) + 1;
  assert.equal(days, 30);
  assert.equal(sameDay(filters.to, NOW), true);
  assert.equal(sameDay(filters.from, iso("2026-03-02")), true);
});

test("90d 范围包含首尾共 90 天", () => {
  const filters = ok({ preset: "90d" });
  const days = Math.round((filters.to.getTime() - filters.from.getTime()) / 86400000) + 1;
  assert.equal(days, 90);
});

test("今年范围从 01-01 到今天", () => {
  const filters = ok({ preset: "year" });
  assert.equal(sameDay(filters.from, iso("2026-01-01")), true);
  assert.equal(sameDay(filters.to, NOW), true);
});

test("全部范围从最早事件日期到今天", () => {
  const filters = ok({ preset: "all" }, new Date("2020-06-15T00:00:00.000Z"));
  assert.equal(sameDay(filters.from, iso("2020-06-15")), true);
  assert.equal(sameDay(filters.to, NOW), true);
});

test("自定义合法范围原样返回", () => {
  const filters = ok({ preset: "custom", from: "2026-02-01", to: "2026-02-28" });
  assert.equal(sameDay(filters.from, iso("2026-02-01")), true);
  assert.equal(sameDay(filters.to, iso("2026-02-28")), true);
});

test("自定义开始日晚于结束日返回校验错误", () => {
  const result = parseStatisticsFilters({ preset: "custom", from: "2026-03-01", to: "2026-02-01" }, NOW);
  assert.equal(result.ok, false);
});

test("结束日晚于今天返回校验错误", () => {
  const result = parseStatisticsFilters({ preset: "custom", from: "2026-03-01", to: "2026-04-01" }, NOW);
  assert.equal(result.ok, false);
});

test("上一周期与当前周期等长且紧邻", () => {
  const filters = ok({ preset: "month", compare: "previous" });
  const previous = comparisonRange(filters);
  assert.ok(previous);
  const currentLength = filters.to.getTime() - filters.from.getTime();
  const previousLength = previous.to.getTime() - previous.from.getTime();
  assert.equal(previousLength, currentLength);
  // 紧邻：上一周期恰好结束于当前周期开始前 1ms
  assert.equal(previous.to.getTime(), filters.from.getTime() - 1);
});

test("去年同期处理闰年不产生无效日期", () => {
  // 2026-03-31 的去年同期为 2025-03-31（无闰日问题）
  const filters = ok({ preset: "month", compare: "year-over-year" });
  const previous = comparisonRange(filters);
  assert.ok(previous);
  assert.equal(sameDay(previous.from, iso("2025-03-01")), true);
  assert.equal(sameDay(previous.to, iso("2025-03-31")), true);
});

test("全部范围按数据跨度自动选择粒度", () => {
  const small = ok({ preset: "all" }, new Date("2026-02-01T00:00:00.000Z"));
  assert.ok(["day", "week", "month"].includes(chooseGranularity(small.from, small.to)));

  // 6 年跨度 → 半年或计划规定值
  const wide = ok({ preset: "all" }, new Date("2020-01-01T00:00:00.000Z"));
  assert.equal(chooseGranularity(wide.from, wide.to), "half-year");
});

test("无效 scope、preset、comparison 回落默认值", () => {
  const filters = ok({ scope: "bogus", preset: "bogus", compare: "bogus" });
  assert.equal(filters.scope, "overview");
  assert.equal(filters.preset, "30d");
  assert.equal(filters.comparison, "none");
});

test("buildBuckets 生成连续桶且覆盖整个范围", () => {
  const filters = ok({ preset: "month" });
  const buckets = buildBuckets(filters);
  assert.ok(buckets.length >= 1);
  assert.equal(sameDay(buckets[0].from, filters.from), true);
  const last = buckets[buckets.length - 1];
  // 最后一个桶覆盖 to
  assert.ok(last.to.getTime() >= filters.to.getTime());
  // 桶之间连续无缝隙
  for (let i = 1; i < buckets.length; i++) {
    assert.equal(buckets[i].from.getTime(), buckets[i - 1].to.getTime() + 1);
  }
});
