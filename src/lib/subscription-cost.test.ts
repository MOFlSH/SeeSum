import assert from "node:assert/strict";
import test from "node:test";
import { estimateSubscriptionCosts, selectLatestPaidServiceBill } from "./subscription-cost";

test("custom cost uses service coverage independently of planned payment date", () => {
  const costs = estimateSubscriptionCosts({ price: 365, billingCycle: "CUSTOM", purchaseDate: "2026-01-01",
    serviceExpiresAt: "2027-01-01", nextRenewalDate: "2026-03-01" });
  assert.equal(costs.annual, 365);
  assert.equal(estimateSubscriptionCosts({ price: 365, billingCycle: "CUSTOM", purchaseDate: "2026-01-01",
    serviceExpiresAt: null, nextRenewalDate: "2027-01-01" }).annual, null);
});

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

test("estimateSubscriptionCosts excludes lifetime services from recurring spend", () => {
  const costs = estimateSubscriptionCosts({
    price: 99,
    billingCycle: "YEARLY",
    subStatus: "lifetime"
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

test("selectLatestPaidServiceBill ignores unpaid or incomplete service periods", () => {
  const bill = selectLatestPaidServiceBill([
    { amount: 10, status: "paid", periodStart: "2026-01-01", periodEnd: "2026-02-01" },
    { amount: 99, status: "upcoming", periodStart: "2026-02-01", periodEnd: "2026-03-01" },
    { amount: 120, status: "paid", periodStart: "2026-03-01", periodEnd: null }
  ]);

  assert.equal(bill?.amount, 10);
});
