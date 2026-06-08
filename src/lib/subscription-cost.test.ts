import assert from "node:assert/strict";
import test from "node:test";
import { estimateSubscriptionCosts } from "./subscription-cost";

test("estimateSubscriptionCosts supports custom billing cycles from start to renewal date", () => {
  const costs = estimateSubscriptionCosts({
    price: 168.43,
    billingCycle: "CUSTOM",
    purchaseDate: new Date("2026-06-22T00:00:00.000Z"),
    nextRenewalDate: new Date("2028-07-22T00:00:00.000Z")
  });

  assert.equal(costs.annual, 80.78);
  assert.equal(costs.monthly, 6.73);
});

test("estimateSubscriptionCosts excludes one-time purchases", () => {
  const costs = estimateSubscriptionCosts({
    price: 168.43,
    billingCycle: "ONE_TIME"
  });

  assert.equal(costs.annual, null);
  assert.equal(costs.monthly, null);
});

test("estimateSubscriptionCosts prefers the latest paid bill service period", () => {
  const costs = estimateSubscriptionCosts({
    price: 800,
    billingCycle: "CUSTOM",
    purchaseDate: new Date("2024-07-24T00:00:00.000Z"),
    nextRenewalDate: new Date("2034-07-31T00:00:00.000Z"),
    subscriptionBills: [
      {
        amount: 115,
        status: "paid",
        periodStart: new Date("2025-07-28T00:00:00.000Z"),
        periodEnd: new Date("2026-07-28T00:00:00.000Z")
      },
      {
        amount: 800,
        status: "paid",
        periodStart: new Date("2026-07-31T00:00:00.000Z"),
        periodEnd: new Date("2034-07-31T00:00:00.000Z")
      }
    ]
  });

  assert.equal(costs.annual, 99.93);
  assert.equal(costs.monthly, 8.33);
});
