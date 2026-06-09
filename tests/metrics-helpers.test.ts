import assert from "node:assert/strict";
import test from "node:test";
import { buildCategoryDistribution, buildMetricSummary } from "../src/lib/metrics";

test("buildMetricSummary combines aggregate sums and physical status counts", () => {
  const summary = buildMetricSummary({
    currentHolding: 3200,
    cumulativePurchase: 5000,
    activeDailyCost: 12.5,
    annualSubscription: 1200,
    monthSubscription: 100,
    statusCounts: [
      { status: "ACTIVE", count: 2 },
      { status: "RETIRED", count: 1 },
      { status: "SOLD", count: 1 }
    ]
  });

  assert.deepEqual(summary, {
    currentHolding: 3200,
    cumulativePurchase: 5000,
    activeDailyCost: 12.5,
    assetCount: 4,
    activeCount: 2,
    retiredCount: 1,
    soldCount: 1,
    lostCount: 0,
    annualSubscription: 1200,
    monthSubscription: 100
  });
});

test("buildCategoryDistribution maps grouped category ids and keeps uncategorized assets", () => {
  const distribution = buildCategoryDistribution(
    [
      { categoryId: "cat-1", value: 2000, count: 2 },
      { categoryId: null, value: 300, count: 1 }
    ],
    [{ id: "cat-1", name: "电子产品" }]
  );

  assert.deepEqual(distribution, [
    { name: "电子产品", value: 2000, count: 2 },
    { name: "未分类", value: 300, count: 1 }
  ]);
});
