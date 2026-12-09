import assert from "node:assert/strict";
import test from "node:test";
import { buildDailyCostAnalysis, buildTargetProgress } from "../src/lib/daily-cost-analysis";
import { assetHeldDays, dailyCost } from "../src/lib/format";

const dailyGoal = { targetType: "DAILY_COST", targetValue: 10, targetUnit: "DAY" };

test("缺少购买日期时日均成本返回 null，不会被当成持有 1 天", () => {
  const asset = { price: 5000, purchaseDate: null, status: "ACTIVE" };
  assert.equal(assetHeldDays(asset), null);
  assert.equal(dailyCost(asset), null);
  assert.equal(buildTargetProgress({ ...asset, ...dailyGoal, totalCost: 5000 }), null);
});

test("已结束状态缺少结束日期时返回 null 并提示补充对应日期", () => {
  const asset = { price: 1000, purchaseDate: "2026-01-01", status: "RETIRED", retiredDate: null };
  assert.equal(assetHeldDays(asset), null);
  assert.equal(dailyCost(asset), null);
  const analysis = buildDailyCostAnalysis({ ...asset, totalCost: 1000 });
  assert.equal(analysis.reason, "missingEndDate");
});

test("卡片与详情共用 inclusiveDays，卖出后目标进度按真实成本计算", () => {
  const sold = {
    price: 1000,
    purchaseDate: "2026-01-01",
    status: "SOLD",
    soldDate: "2026-01-10",
    soldPrice: 800,
    totalCost: 200,
    ...dailyGoal
  };
  // 2026-01-01 到 2026-01-10 含首尾共 10 天，真实成本 200 元，目标 10 元/天 → 20 天目标。
  assert.equal(assetHeldDays(sold), 10);
  assert.equal(dailyCost(sold), 20);
  assert.deepEqual(buildTargetProgress(sold), {
    heldDays: 10,
    targetDays: 20,
    percentage: 50,
    remainingDays: 10,
    achieved: false,
    ended: true
  });
  const analysis = buildDailyCostAnalysis(sold);
  assert.equal(analysis.reason, null);
  assert.equal(analysis.heldDays, 10);
  assert.equal(analysis.targetDays, 20);
  assert.equal(Math.round((analysis.progress ?? 0) * 100) / 100, 50);
  assert.equal(analysis.remainingDays, 10);
});

test("卖出盈利、零成本、无目标和倒挂日期都不会产生负进度或 NaN", () => {
  const base = { purchaseDate: "2026-01-01", status: "SOLD", soldDate: "2026-01-10", ...dailyGoal };
  // 卖出价高于投入：真实成本为负，日均仍按真实成本 / 持有天数展示，但不计算负目标进度。
  assert.equal(dailyCost({ ...base, price: 1000, soldPrice: 1500 }), -50);
  assert.equal(buildTargetProgress({ ...base, totalCost: -500 }), null);

  // 零成本同样没有可摊薄的目标。
  assert.equal(buildTargetProgress({ ...base, totalCost: 0 }), null);

  // 未设置目标时保持 null。
  assert.equal(buildTargetProgress({ purchaseDate: "2026-01-01", status: "ACTIVE", totalCost: 1000 }), null);

  // 结束日期早于购买日期时，不计算持有天数或目标，避免出现 1 天兜底或 NaN / Infinity。
  const inverted = { purchaseDate: "2026-01-10", status: "SOLD", soldDate: "2026-01-01" };
  assert.equal(assetHeldDays(inverted), null);
  assert.equal(dailyCost({ ...inverted, price: 100 }), null);
  assert.equal(buildTargetProgress({ ...inverted, totalCost: 100, ...dailyGoal }), null);
  assert.equal(buildDailyCostAnalysis({ ...inverted, totalCost: 100 }).reason, "invalidDate");

  const analysis = buildDailyCostAnalysis({ purchaseDate: "2026-01-01", status: "ACTIVE", totalCost: 0 });
  assert.equal(analysis.reason, "missingCost");

  const recovered = buildDailyCostAnalysis({ purchaseDate: "2026-01-01", status: "SOLD", soldDate: "2026-01-10", totalCost: -500 });
  assert.equal(recovered.reason, "recoveredCost");
});