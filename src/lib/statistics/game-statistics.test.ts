import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGameStatistics } from "./game-statistics";
import { buildBuckets } from "./range";
import {
  STATISTICS_FIXTURE_NOW,
  fixtureGames,
  fixtureGameOwnerships,
  fixtureGameAddOns,
  fixtureGameWishes,
  iso,
} from "./test-fixtures";
import type { GameStatisticRow, GameOwnershipStatisticRow, GameAddOnStatisticRow, GameWishStatisticRow } from "./test-fixtures";
import type { StatisticsFilters } from "./types";

const NOW = STATISTICS_FIXTURE_NOW;

function allFilters(): StatisticsFilters {
  return {
    scope: "games",
    preset: "custom",
    from: iso("2026-01-01"),
    to: iso("2026-03-31"),
    comparison: "none",
  };
}

function build(overrides?: {
  games?: GameStatisticRow[];
  ownerships?: GameOwnershipStatisticRow[];
  addOns?: GameAddOnStatisticRow[];
  wishes?: GameWishStatisticRow[];
  filters?: StatisticsFilters;
}) {
  return buildGameStatistics({
    games: overrides?.games ?? fixtureGames,
    ownerships: overrides?.ownerships ?? fixtureGameOwnerships,
    addOns: overrides?.addOns ?? fixtureGameAddOns,
    wishes: overrides?.wishes ?? fixtureGameWishes,
    filters: overrides?.filters ?? allFilters(),
    buckets: buildBuckets(overrides?.filters ?? allFilters()),
    now: NOW,
  });
}

function metric(stats: ReturnType<typeof build>, key: string) {
  const found = stats.metrics.find((m) => m.key === key);
  assert.ok(found, `metric ${key} not found`);
  return found;
}

function trendSum(stats: ReturnType<typeof build>, key: string, field: string) {
  const trend = stats.trends[key];
  assert.ok(trend, `trend ${key} not found`);
  return trend.reduce((sum, point) => sum + (point.values[field] ?? 0), 0);
}

function monthSum(stats: ReturnType<typeof build>, key: string, month: string, field: string) {
  const trend = stats.trends[key];
  assert.ok(trend, `trend ${key} not found`);
  const matched = trend.filter((p) => p.key.startsWith(month));
  assert.ok(matched.length > 0, `no bucket for ${month} in ${key}`);
  return matched.reduce((sum, point) => sum + (point.values[field] ?? 0), 0);
}

function distributionValue(stats: ReturnType<typeof build>, prefix: string, name: string) {
  const found = stats.distributions.find((d) => d.key.startsWith(prefix) && d.name === name);
  assert.ok(found, `distribution ${prefix}-${name} not found`);
  return found;
}

// ===== 核心金额指标 =====

test("cumulative and current investment include body plus included add-ons", () => {
  const stats = build();
  assert.equal(metric(stats, "total-invested").value, 928);
  assert.equal(metric(stats, "current-invested").value, 628);
});

test("recovery only counts sold versions and real cost allows negative values", () => {
  const stats = build();
  assert.equal(metric(stats, "recovered").value, 200);
  assert.equal(metric(stats, "real-cost").value, 728);

  // 卖出价高于投入 → 单个版本真实成本为负；构造卖出 400 > 投入 300
  const negative = build({
    ownerships: fixtureGameOwnerships.map((o) =>
      o.id === "own-sold" ? { ...o, soldAmountCny: 400 } : o
    ),
  });
  assert.equal(metric(negative, "real-cost").value, 928 - 400);
});

test("period net spend buckets by purchase, add-on, and sale dates", () => {
  const stats = build();
  assert.equal(metric(stats, "period-net-spend").value, 728);
  const purchaseTotal = trendSum(stats, "cash-flow", "purchase");
  assert.equal(purchaseTotal, 898);
  assert.equal(trendSum(stats, "cash-flow", "addon"), 30);
  assert.equal(trendSum(stats, "cash-flow", "recovery"), 200);
  assert.equal(trendSum(stats, "cash-flow", "net"), 728);
});

test("cash-flow buckets split by month", () => {
  const stats = build();
  assert.equal(monthSum(stats, "cash-flow", "2026-01", "purchase"), 488);
  assert.equal(monthSum(stats, "cash-flow", "2026-02", "purchase"), 410);
  assert.equal(monthSum(stats, "cash-flow", "2026-02", "addon"), 30);
  assert.equal(monthSum(stats, "cash-flow", "2026-03", "recovery"), 200);
  assert.equal(monthSum(stats, "cash-flow", "2026-03", "net"), -200);
});

// ===== 数量与效率指标 =====

test("collection count counts catalogs, not ownership rows", () => {
  const stats = build();
  assert.equal(metric(stats, "current-collection-count").value, 5);
  assert.equal(metric(stats, "active-ownership-count").value, 6);
  assert.equal(metric(stats, "active-ownership-count").value, 6);
});

test("completion rate uses catalog-level play status", () => {
  const stats = build();
  assert.equal(metric(stats, "completion-rate").value, 0.5);
});

test("add-on share relates included add-ons to total investment", () => {
  const stats = build();
  assert.equal(metric(stats, "add-on-invested").value, 30);
  assert.equal(metric(stats, "add-on-share").value, 0.03);
});

test("paid average and median ignore free, gift, and subscription versions", () => {
  const stats = build();
  assert.equal(metric(stats, "paid-average-price").value, 179.6);
  assert.equal(metric(stats, "paid-median-price").value, 120);
});

test("duplicate purchase metrics keep the earliest paid version", () => {
  const stats = build();
  assert.equal(metric(stats, "duplicate-purchase-count").value, 1);
  assert.equal(metric(stats, "duplicate-purchase-invested").value, 350);
});

test("recovery rate uses sold physical versions only", () => {
  const stats = build();
  assert.equal(metric(stats, "recovery-rate").value, 0.67);
});

test("rated average ignores unscored catalogs", () => {
  const stats = build();
  assert.equal(metric(stats, "rated-average").value, 8.33);
});

// ===== 愿望单独立统计 =====

test("wishlist metrics stay separate from asset metrics", () => {
  const stats = build();
  assert.equal(metric(stats, "wishlist-count").value, 1);
  assert.ok(distributionValue(stats, "wishlist-priority", "HIGH").value >= 1);
  assert.ok(distributionValue(stats, "wishlist-platform", "Switch").value >= 1);
  assert.equal(metric(stats, "current-collection-count").value, 5, "仅愿望单和纯历史游戏不进入当前收藏数");
});

// ===== 趋势 =====

test("new paid ownerships trend counts purchased versions per bucket", () => {
  const stats = build();
  assert.equal(monthSum(stats, "new-paid-ownerships", "2026-01", "value"), 3);
  assert.equal(monthSum(stats, "new-paid-ownerships", "2026-02", "value"), 2);
  assert.equal(monthSum(stats, "new-paid-ownerships", "2026-03", "value"), 0);
});

// ===== 构成 =====

test("platform distribution uses active version counts and cumulative investment", () => {
  const stats = build();
  assert.equal(distributionValue(stats, "platform-count", "Steam").value, 4);
  assert.equal(distributionValue(stats, "platform-count", "Switch").value, 1);
  assert.equal(distributionValue(stats, "platform-invested", "Steam").value, 278);
});

test("play status distribution counts catalogs, not versions", () => {
  const stats = build();
  assert.equal(distributionValue(stats, "play-status", "FINISHED").value, 2);
  assert.equal(distributionValue(stats, "play-status", "BACKLOG").value, 2);
  assert.equal(distributionValue(stats, "play-status", "COMPLETED").value, 1);
  assert.equal(distributionValue(stats, "play-status", "FINISHED").label, "已通关");
});

test("media format distribution keeps enum names but exposes Chinese labels", () => {
  const stats = build();
  const digital = distributionValue(stats, "media-count", "DIGITAL");
  assert.equal(digital.value, 5);
  assert.equal(digital.label, "数字版");
  assert.equal(distributionValue(stats, "media-count", "CARTRIDGE").label, "卡带");
});

test("rating band distribution only counts rated catalogs", () => {
  const stats = build();
  assert.equal(distributionValue(stats, "rating-band", "9.0-10.0").value, 1);
  assert.equal(distributionValue(stats, "rating-band", "8.0-8.5").value, 1);
});

// ===== 数据质量 =====

test("quality flags paid version missing paid CNY, purchase date, and incomplete sales", () => {
  const stats = build({
    ownerships: fixtureGameOwnerships.map((o) => {
      if (o.id === "own-multi-steam") return { ...o, paidAmountCny: null };
      if (o.id === "own-backlog") return { ...o, purchaseDate: null };
      if (o.id === "own-sold") return { ...o, soldDate: null };
      return o;
    }),
  });
  const codes = stats.quality.map((q) => q.code);
  assert.ok(codes.includes("missing-paid-cny"));
  assert.ok(codes.includes("missing-purchase-date"));
  assert.ok(codes.includes("incomplete-sale"));
});

test("all old playtime outputs are gone from the statistics contract", () => {
  const stats = build();
  const keys = stats.metrics.map((m) => m.key).join(",");
  assert.ok(!keys.includes("playtime"));
  assert.ok(!keys.includes("hourly"));
  const allOutput = JSON.stringify(stats);
  assert.ok(!allOutput.includes("playtimeMinutes"));
  assert.ok(!allOutput.includes("total-playtime-hours"));
  assert.ok(!allOutput.includes("overall-hourly-cost"));
});
