import assert from "node:assert/strict";
import test from "node:test";
import {
  addBillInputSchema,
  assertSubscriptionDateRange,
  buildInitialSubscriptionBill,
  calculateMetrics,
  resolveNextRenewalDateAfterBill,
  subscriptionDateInputSchema,
  updateSubscriptionInputSchema
} from "./subscription-service";
import { mapSubscriptionError, SubscriptionBillNotFoundError, SubscriptionNotFoundError } from "./subscription-errors";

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

test("calculateMetrics keeps historical cost references for cancelled recurring subscriptions", () => {
  const metrics = calculateMetrics(
    {
      price: 120,
      billingCycle: "MONTHLY",
      subStatus: "cancelled",
      purchaseDate: new Date("2026-01-01T00:00:00.000Z")
    },
    []
  );

  assert.equal(metrics.annualizedCost, 1440);
  assert.equal(metrics.monthlyEquivalent, 120);
  assert.equal(metrics.dailyEquivalent, 3.95);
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

test("subscription date input accepts valid calendar dates and zoned ISO timestamps", () => {
  assert.equal(subscriptionDateInputSchema.safeParse("2024-02-29").success, true);
  assert.equal(subscriptionDateInputSchema.safeParse("2026-01-01T00:00:00+08:00").success, true);
  assert.equal(subscriptionDateInputSchema.safeParse(new Date("2026-01-01T00:00:00.000Z")).success, true);
});

test("subscription date input rejects invalid, blank, and timezone-less strings", () => {
  for (const value of [
    "",
    " ",
    "not-a-date",
    "2026-02-29",
    "2026-02-30",
    "2026-02-30T00:00:00Z",
    "2026-01-01T00:00:00"
  ]) {
    assert.equal(subscriptionDateInputSchema.safeParse(value).success, false, value);
  }

  assert.equal(subscriptionDateInputSchema.safeParse(new Date("invalid")).success, false);
});

test("subscription schemas reject a non-forward service period", () => {
  assert.equal(updateSubscriptionInputSchema.safeParse({
    startDate: "2026-05-01",
    nextRenewalDate: "2026-05-01"
  }).success, false);
  assert.equal(addBillInputSchema.safeParse({
    billDate: "2026-05-01",
    amount: 10,
    periodStart: "2026-06-01",
    periodEnd: "2026-05-31"
  }).success, false);
});

test("partial subscription updates can validate the merged service period", () => {
  assert.throws(
    () => assertSubscriptionDateRange("2026-06-01", "2026-05-31", "nextRenewalDate"),
    /结束日期必须晚于开始日期/
  );
});

test("paid bills without an explicit service period never guess a renewal date", () => {
  assert.equal(resolveNextRenewalDateAfterBill(
    {
      autoRenew: true,
      billingCycle: "MONTHLY",
      nextRenewalDate: new Date("2026-10-01T00:00:00.000Z")
    },
    {
      billDate: new Date("2026-01-01T00:00:00.000Z"),
      status: "paid"
    }
  ), null);

  assert.equal(resolveNextRenewalDateAfterBill(
    { autoRenew: true, billingCycle: "MONTHLY" },
    { billDate: new Date("2026-01-01T00:00:00.000Z"), status: "paid" }
  ), null);
});

test("subscription API errors have stable status mappings", () => {
  assert.equal(mapSubscriptionError(updateSubscriptionInputSchema.safeParse({ startDate: "not-a-date" }).error).status, 400);
  assert.equal(mapSubscriptionError(new SubscriptionNotFoundError()).status, 404);
  assert.equal(mapSubscriptionError(new SubscriptionBillNotFoundError()).status, 404);
  assert.deepEqual(mapSubscriptionError(new Error("database details")), {
    status: 500,
    body: { error: "服务器内部错误" }
  });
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
