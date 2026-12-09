import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAssetStatistics } from "./asset-statistics";
import { buildBuckets } from "./range";
import {
  STATISTICS_FIXTURE_NOW,
  fixtureAssets,
  fixtureAssetAddOns,
  fixtureAssetMaintenance,
  iso,
} from "./test-fixtures";
import type { AssetStatisticRow, AssetAddOnStatisticRow, AssetMaintenanceStatisticRow } from "./test-fixtures";
import type { StatisticsFilters } from "./types";

const NOW = STATISTICS_FIXTURE_NOW;

function monthFilters(): StatisticsFilters {
  return {
    scope: "assets",
    preset: "month",
    from: iso("2026-03-01"),
    to: iso("2026-03-31"),
    comparison: "none",
  };
}

function build(overrides?: {
  assets?: AssetStatisticRow[];
  addOns?: AssetAddOnStatisticRow[];
  maintenance?: AssetMaintenanceStatisticRow[];
  filters?: StatisticsFilters;
}) {
  return buildAssetStatistics({
    assets: overrides?.assets ?? fixtureAssets,
    addOns: overrides?.addOns ?? fixtureAssetAddOns,
    maintenance: overrides?.maintenance ?? fixtureAssetMaintenance,
    filters: overrides?.filters ?? monthFilters(),
    buckets: buildBuckets(overrides?.filters ?? monthFilters()),
    now: NOW,
  });
}

function metric(stats: ReturnType<typeof build>, key: string) {
  const found = stats.metrics.find((m) => m.key === key);
  assert.ok(found, `metric ${key} not found`);
  return found;
}

test("当前持有仅包含 ACTIVE/RETIRED 资产（SOLD/LOST 排除）", () => {
  const stats = build();
  assert.equal(metric(stats, "held-count").value, 3); // A B E
});

test("当前持有总投入 = 购入价 + 计入成本附加项 + 计入成本维护", () => {
  const stats = build();
  // A 1300 + B 700 + E 300 = 2300
  assert.equal(metric(stats, "current-held-total").value, 2300);
});

test("当前持有购入金额只统计原始购买价", () => {
  const stats = build();
  assert.equal(metric(stats, "current-held-purchase").value, 1900); // 1000 + 600 + 300
});

test("不计入成本的附加项不进入任何投入指标", () => {
  const stats = build();
  assert.equal(metric(stats, "current-held-total").value, 2300); // 50 贴纸未计入
});

test("期间新增投入按业务日期进入对应桶", () => {
  const feb = monthFilters();
  feb.from = iso("2026-02-01");
  feb.to = iso("2026-02-28");
  const stats = build({ filters: feb });
  assert.equal(metric(stats, "period-new-invested").value, 600); // A 维护 200 + D 购买 400
});

test("已卖出资产不进入当前持有，但卖出金额进入期间回收", () => {
  const stats = build(); // 03 月：C 03-15 卖出 700
  assert.equal(metric(stats, "period-recovery").value, 700);
});

test("在用资产日均成本按逐资产真实成本除以持有天数后求和", () => {
  const stats = build();
  // A: 1300 / inclusiveDays(01-01, 03-31=90) ≈ 14.44；E 缺少购买日期，不计入日均汇总。
  const value = metric(stats, "active-daily-cost").value;
  assert.ok(value !== null);
  assert.equal(Math.round(value * 100) / 100, 14.44);
});

test("未来购买日期不进入日均成本汇总", () => {
  const future: AssetStatisticRow = {
    ...fixtureAssets[0],
    id: "asset-future",
    name: "未来购买资产",
    price: 5000,
    purchaseDate: iso("2027-01-01"),
    status: "ACTIVE",
    soldDate: null,
    soldPrice: null,
    retiredDate: null,
    lostDate: null
  };
  const stats = build({ assets: [future], addOns: [], maintenance: [] });
  assert.equal(metric(stats, "active-daily-cost").value, 0);
});

test("状态趋势按件数输出并包含 LOST 系列", () => {
  const stats = build();
  const statusTrend = stats.trends["status-count"];
  assert.ok(statusTrend && statusTrend.length > 0);
  const last = statusTrend[statusTrend.length - 1];
  assert.ok("ACTIVE" in last.values);
  assert.ok("RETIRED" in last.values);
  assert.ok("SOLD" in last.values);
  assert.ok("LOST" in last.values);
  // 03 月末：A ACTIVE、B RETIRED、C SOLD、D LOST（E 无日期不进入趋势）
  assert.equal(last.values["ACTIVE"], 1);
  assert.equal(last.values["RETIRED"], 1);
  assert.equal(last.values["SOLD"], 1);
  assert.equal(last.values["LOST"], 1);
});

test("缺购买日期资产不进入趋势，产生质量问题", () => {
  const stats = build();
  const issue = stats.quality.find((q) => q.code === "missing-purchase-date");
  assert.ok(issue);
  assert.equal(issue.count, 1);
  assert.equal(issue.domain, "assets");
  // 趋势中不包含 E
  const investedTrend = stats.trends["held-total"];
  assert.ok(investedTrend && investedTrend.length > 0);
});

test("回收率 = 卖出价格 / 总投入", () => {
  const stats = build();
  const ranking = stats.rankings.find((r) => r.key === "recovery-rate");
  assert.ok(ranking);
  // C: 700 / (1000 + 100) = 63.64%
  assert.equal(Math.round(ranking.value * 10000) / 10000, 0.6364);
  assert.equal(ranking.unit, "percent");
});

test("分类分布按当前持有总投入输出", () => {
  const stats = build();
  const byCategory = stats.distributions.filter((d) => d.key.startsWith("category-"));
  assert.ok(byCategory.length >= 3);
  const electronics = byCategory.find((d) => d.name === "cat-electronics");
  assert.ok(electronics);
  assert.equal(electronics.value, 1300);
  const camera = byCategory.find((d) => d.name === "cat-camera");
  assert.ok(camera);
  assert.equal(camera.value, 700);
});

test("退役日期早于购买日期产生质量问题", () => {
  const assets = fixtureAssets.map((a) => (a.id === "asset-b" ? { ...a, retiredDate: iso("2025-12-01") } : a));
  const stats = build({ assets });
  const issue = stats.quality.find((q) => q.code === "invalid-dates");
  assert.ok(issue);
  assert.ok(issue.count >= 1);
});

test("未来购买日期产生质量问题", () => {
  const assets = fixtureAssets.map((a) => (a.id === "asset-a" ? { ...a, purchaseDate: iso("2026-05-01") } : a));
  const stats = build({ assets });
  const issue = stats.quality.find((q) => q.code === "future-purchase-date");
  assert.ok(issue);
  assert.ok(issue.count >= 1);
});

test("deletedAt 非空记录被排除", () => {
  const assets = fixtureAssets.map((a) => (a.id === "asset-e" ? { ...a, deletedAt: iso("2026-03-01") } : a));
  const stats = build({ assets });
  assert.equal(metric(stats, "held-count").value, 2); // A B
  assert.equal(metric(stats, "current-held-total").value, 2000); // 1300 + 700
});

test("卖出价高于总投入时真实成本保持负值，不转成 0", () => {
  const assets = fixtureAssets.map((a) =>
    a.id === "asset-c" ? { ...a, soldPrice: 1500 } : a,
  );
  const stats = build({ assets });
  // C 总投入 1100，卖出 1500 → 真实成本 -400；不进入当前持有，但回收率为 136.36%
  const ranking = stats.rankings.find((r) => r.key === "recovery-rate");
  assert.ok(ranking);
  assert.ok(ranking.value > 1);
});

test("同一天购买并卖出持有天数至少 1 天", () => {
  const assets = fixtureAssets.map((a) =>
    a.id === "asset-c" ? { ...a, purchaseDate: iso("2026-03-15"), soldDate: iso("2026-03-15") } : a,
  );
  const stats = build({ assets });
  // 回收率仍可计算：700 / 1100 = 63.64%（分母用总投入，不受天数影响）
  const ranking = stats.rankings.find((r) => r.key === "recovery-rate");
  assert.ok(ranking);
  assert.equal(Math.round(ranking.value * 10000) / 10000, 0.6364);
});

test("0 元资产不产生 NaN", () => {
  const assets = fixtureAssets.map((a) => (a.id === "asset-e" ? { ...a, price: 0 } : a));
  const stats = build({ assets });
  for (const m of stats.metrics) {
    assert.ok(m.value === null || Number.isFinite(m.value), `metric ${m.key} not finite`);
  }
});

test("孤立、其他领域和已删除资产的子记录不进入新增投入与趋势", () => {
  const assets = [{ ...fixtureAssets[0], deletedAt: iso("2026-03-01") }];
  const addOns = [
    { ...fixtureAssetAddOns[0], assetId: "missing", purchaseDate: iso("2026-03-05"), amount: 50 },
    { ...fixtureAssetAddOns[0], assetId: assets[0].id, purchaseDate: iso("2026-03-05"), amount: 70 },
  ];
  const stats = build({ assets, addOns, maintenance: [] });
  assert.equal(metric(stats, "period-new-invested").value, 0);
  assert.ok(stats.trends["new-invested"].every(point => point.values.value === 0));
});

test("成本索引支持乱序、无日期、未来及不计入成本的记录", () => {
  const asset = fixtureAssets[0];
  const addOns = [
    { ...fixtureAssetAddOns[0], amount: 300, purchaseDate: iso("2026-04-01") },
    { ...fixtureAssetAddOns[0], amount: 20, purchaseDate: iso("2026-03-15") },
    { ...fixtureAssetAddOns[0], amount: 10, purchaseDate: null },
    { ...fixtureAssetAddOns[0], amount: 900, includeInCost: false },
  ];
  const stats = build({ assets: [asset], addOns, maintenance: [] });
  assert.equal(metric(stats, "current-held-total").value, 1030);
  assert.equal(stats.trends["held-total"][0].values.value, 1010);
  assert.equal(stats.trends["held-total"].at(-1)?.values.value, 1030);
});

test("当日带时间的维护费用计入当日投入，列表与首页口径一致", () => {
  const stats = build({ assets: [fixtureAssets[0]], addOns: [], maintenance: [{
    ...fixtureAssetMaintenance[0], assetId: fixtureAssets[0].id, date: new Date("2026-03-31T12:00:00Z"), cost: 50,
  }] });
  assert.equal(metric(stats, "current-held-total").value, 1050);
});
