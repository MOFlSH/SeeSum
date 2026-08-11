import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGameStatistics } from "./game-statistics";
import { buildBuckets } from "./range";
import { STATISTICS_FIXTURE_NOW, fixtureGames, fixtureGameAddOns, iso } from "./test-fixtures";
import type { GameStatisticRow, GameAddOnStatisticRow } from "./test-fixtures";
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
  addOns?: GameAddOnStatisticRow[];
  filters?: StatisticsFilters;
}) {
  return buildGameStatistics({
    games: overrides?.games ?? fixtureGames,
    addOns: overrides?.addOns ?? fixtureGameAddOns,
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

test("游戏库累计投入包含计入成本 DLC，排除 WISHLIST", () => {
  const stats = build();
  assert.equal(metric(stats, "total-invested").value, 560); // G1 150 + G2 350 + G3 60
});

test("游戏真实成本扣除实体卖出金额", () => {
  const stats = build();
  assert.equal(metric(stats, "real-cost").value, 360); // 150 + 150 + 60
});

test("整体每小时成本使用加权公式", () => {
  const stats = build();
  // (150 + 150) / (10 + 5) = 20
  assert.equal(metric(stats, "overall-hourly-cost").value, 20);
});

test("已拥有游戏数排除 WISHLIST", () => {
  const stats = build();
  assert.equal(metric(stats, "owned-count").value, 3);
});

test("通关率分母排除 WISHLIST，SOLD 不自动视为通关", () => {
  const stats = build();
  // FINISHED 1 / 3 = 33.33%
  const value = metric(stats, "completion-rate").value;
  assert.ok(value !== null);
  assert.equal(Math.round(value * 10000) / 10000, 0.3333);
});

test("总游玩时长以小时输出", () => {
  const stats = build();
  assert.equal(metric(stats, "total-playtime-hours").value, 15);
});

test("期间新增投入按游戏与追加内容购买日期归集", () => {
  const feb = allFilters();
  feb.from = iso("2026-02-01");
  feb.to = iso("2026-02-28");
  const stats = build({ filters: feb });
  assert.equal(metric(stats, "period-new-invested").value, 60); // G3 02-01
});

test("零游玩时长游戏不进入每小时成本分子分母并产生质量提示", () => {
  const stats = build();
  const issue = stats.quality.find((q) => q.code === "zero-playtime");
  assert.ok(issue);
  assert.equal(issue.count, 1); // G3
  assert.equal(issue.domain, "games");
});

test("平台分布可按投入与数量输出", () => {
  const stats = build();
  const byInvested = stats.distributions.find((d) => d.key === "platform-invested-Steam");
  assert.ok(byInvested);
  // G1 150 + G3 60 = 210（G4 WISHLIST 排除）
  assert.equal(byInvested.value, 210);
  const byCount = stats.distributions.find((d) => d.key === "platform-count-Steam");
  assert.ok(byCount);
  assert.equal(byCount.value, 2);
});

test("WISHLIST 不进入平台投入分布", () => {
  const stats = build();
  const switchInvested = stats.distributions.find((d) => d.key === "platform-invested-Switch");
  assert.ok(switchInvested);
  assert.equal(switchInvested.value, 350); // G2 300 + DLC 50
});

test("DLC includeInCost=false 不进入投入", () => {
  const addOns = fixtureGameAddOns.map((a) => (a.id === "dlc-g1-1" ? { ...a, includeInCost: false } : a));
  const stats = build({ addOns });
  // G1 120（DLC 30 不计入）+ G2 350 + G3 60 = 530
  assert.equal(metric(stats, "total-invested").value, 530);
});

test("Digital 标为 SOLD 时不扣除卖出金额", () => {
  const games = fixtureGames.map((g) =>
    g.id === "game-g1" ? { ...g, mediaFormat: "Digital", status: "SOLD", soldPrice: 100 } : g,
  );
  const stats = build({ games });
  // G1 总投入 150，Digital 不扣回收 → 真实成本 150
  assert.equal(metric(stats, "real-cost").value, 360); // G1 150 + G2 150 + G3 60
});

test("DLC 无购买日期：进入累计快照，不进入趋势并提示", () => {
  const addOns = fixtureGameAddOns.map((a) => (a.id === "dlc-g2-1" ? { ...a, purchaseDate: null } : a));
  const stats = build({ addOns });
  // 累计投入仍含 G2 DLC 50
  assert.equal(metric(stats, "total-invested").value, 560);
  const issue = stats.quality.find((q) => q.code === "addon-missing-purchase-date");
  assert.ok(issue);
  assert.equal(issue.count, 1);
});

test("只有零时长游戏时整体每小时成本为 null 而非 0", () => {
  const games = fixtureGames.map((g) => (g.id === "game-g1" ? { ...g, playtimeMinutes: 0 } : g));
  const games2 = games.map((g) => (g.id === "game-g2" ? { ...g, playtimeMinutes: 0 } : g));
  const stats = build({ games: games2 });
  assert.equal(metric(stats, "overall-hourly-cost").value, null);
});

test("多类型字段分布保持 count，不伪造百分比", () => {
  const stats = build();
  const genreCount = stats.distributions.filter((d) => d.key.startsWith("genre-")).reduce((s, d) => s + (d.count ?? 0), 0);
  // G1 有两个类型，genre 总和可大于已拥有游戏数（3）
  assert.ok(genreCount >= 3);
});

test("缺购买日期游戏产生质量提示", () => {
  const games = fixtureGames.map((g) => (g.id === "game-g3" ? { ...g, purchaseDate: null } : g));
  const stats = build({ games });
  const issue = stats.quality.find((q) => q.code === "missing-purchase-date");
  assert.ok(issue);
  assert.equal(issue.count, 1);
});

test("每小时成本排行只统计游玩时长大于 0 的游戏", () => {
  const stats = build();
  const hourly = stats.rankings.filter((r) => r.key.startsWith("top-hourly-cost-"));
  // G3 零时长不进入
  assert.ok(hourly.every((r) => !r.title.includes("G3 零时长游戏")));
  assert.ok(hourly.length >= 1);
});
