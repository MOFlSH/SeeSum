import assert from "node:assert/strict";
import test from "node:test";
import { buildInitialSubscriptionBill, calculateMetrics, resolveNextRenewalDateAfterBill } from "./subscription-service";

test("calculateMetrics estimates custom-cycle annualized and monthly costs from renewal span", () => {
  const metrics = calculateMetrics(
    {
      price: 168.43,
      billingCycle: "CUSTOM",
      purchaseDate: new Date("2026-06-22T00:00:00.000Z"),
      nextRenewalDate: new Date("2028-07-22T00:00:00.000Z"),
      subStatus: "active"
    },
    []
  );

  assert.equal(metrics.annualizedCost, 80.78);
  assert.equal(metrics.monthlyEquivalent, 6.73);
  assert.equal(metrics.dailyEquivalent, 0.22);
});

test("calculateMetrics uses the latest paid bill period for annualized and monthly costs", () => {
  const metrics = calculateMetrics(
    {
      price: 115,
      billingCycle: "CUSTOM",
      purchaseDate: new Date("2024-07-24T00:00:00.000Z"),
      nextRenewalDate: new Date("2034-07-31T00:00:00.000Z"),
      subStatus: "active"
    },
    [
      {
        amount: 115,
        status: "paid",
        billDate: new Date("2024-07-28T00:00:00.000Z"),
        periodStart: new Date("2025-07-28T00:00:00.000Z"),
        periodEnd: new Date("2026-07-28T00:00:00.000Z")
      } as any,
      {
        amount: 800,
        status: "paid",
        billDate: new Date("2025-12-11T00:00:00.000Z"),
        periodStart: new Date("2026-07-31T00:00:00.000Z"),
        periodEnd: new Date("2034-07-31T00:00:00.000Z")
      } as any
    ]
  );

  assert.equal(metrics.totalSpent, 915);
  assert.equal(metrics.annualizedCost, 99.93);
  assert.equal(metrics.monthlyEquivalent, 8.33);
  assert.equal(metrics.dailyEquivalent, 0.27);
});

test("calculateMetrics derives lifetime daily cost from paid amount and used days", () => {
  const metrics = calculateMetrics(
    {
      price: 365,
      billingCycle: "ONE_TIME",
      purchaseDate: new Date(Date.now() - 364 * 86400000),
      subStatus: "lifetime"
    },
    [{ amount: 365, status: "paid" } as any]
  );

  assert.equal(metrics.dailyEquivalent, 1);
});

test("resolveNextRenewalDateAfterBill moves manual paid subscriptions to the paid period end", () => {
  const nextRenewalDate = resolveNextRenewalDateAfterBill(
    {
      autoRenew: false,
      billingCycle: "YEARLY",
      nextRenewalDate: new Date("2025-07-24T00:00:00.000Z")
    },
    {
      billDate: new Date("2025-12-11T00:00:00.000Z"),
      periodEnd: new Date("2034-07-31T00:00:00.000Z"),
      status: "paid"
    }
  );

  assert.equal(nextRenewalDate?.toISOString(), "2034-07-31T00:00:00.000Z");
});

test("resolveNextRenewalDateAfterBill ignores failed manual bills", () => {
  const nextRenewalDate = resolveNextRenewalDateAfterBill(
    {
      autoRenew: false,
      billingCycle: "YEARLY",
      nextRenewalDate: new Date("2025-07-24T00:00:00.000Z")
    },
    {
      billDate: new Date("2025-12-11T00:00:00.000Z"),
      periodEnd: new Date("2034-07-31T00:00:00.000Z"),
      status: "failed"
    }
  );

  assert.equal(nextRenewalDate, null);
});

test("buildInitialSubscriptionBill creates a paid first bill with service period", () => {
  const bill = buildInitialSubscriptionBill({
    isSubscription: true,
    createInitialBill: true,
    price: 115,
    billingCycle: "CUSTOM",
    purchaseDate: "2024-07-28",
    nextRenewalDate: "2025-07-28",
    paymentMethod: "支付宝"
  });

  assert.equal(bill?.amount, 115);
  assert.equal(bill?.status, "paid");
  assert.equal(bill?.periodStart?.toISOString(), "2024-07-28T00:00:00.000Z");
  assert.equal(bill?.periodEnd?.toISOString(), "2025-07-28T00:00:00.000Z");
});

test("buildInitialSubscriptionBill can infer standard-cycle period end", () => {
  const bill = buildInitialSubscriptionBill({
    isSubscription: true,
    createInitialBill: true,
    price: 30,
    billingCycle: "MONTHLY",
    purchaseDate: "2026-01-31"
  });

  assert.equal(bill?.periodEnd?.toISOString(), "2026-02-28T00:00:00.000Z");
});
