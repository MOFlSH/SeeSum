import assert from "node:assert/strict";
import test from "node:test";
import { hasRenewalPlan, isRecurringSubscriptionActive, subscriptionPaymentForecast } from "./subscription-state";

const now = new Date("2026-12-08T12:00:00+08:00");
const end = new Date("2027-01-07T12:00:00+08:00");
const base = { status: "ACTIVE", subStatus: "active", billingCycle: "YEARLY", nextRenewalDate: "2026-12-08T00:00:00+08:00", price: 800 };

test("paused, expired, lifetime, future and deleted subscriptions are excluded consistently", () => {
  for (const subStatus of ["paused", "cancelled", "expired", "lifetime"]) assert.equal(isRecurringSubscriptionActive({ ...base, subStatus }, now), false);
  assert.equal(isRecurringSubscriptionActive({ ...base, purchaseDate: "2027-01-01" }, now), false);
  assert.equal(isRecurringSubscriptionActive({ ...base, deletedAt: "2026-12-01" }, now), false);
});

test("stopping renewal keeps service in use but removes its payment forecast", () => {
  const sub = { ...base, renewalMode: "stop" };
  assert.equal(isRecurringSubscriptionActive(sub, now), true);
  assert.equal(hasRenewalPlan(sub, now), false);
  assert.equal(subscriptionPaymentForecast(sub, [], now, end).count, 0);
});

test("unknown renewal quote is never replaced by purchase price; zero is a known quote", () => {
  assert.deepEqual(subscriptionPaymentForecast(base, [], now, end), { count: 1, amount: 0, unknownCount: 1 });
  assert.deepEqual(subscriptionPaymentForecast({ ...base, renewalPrice: 0 }, [], now, end), { count: 1, amount: 0, unknownCount: 0 });
});

test("upcoming bills take precedence over quotes and do not double count the same renewal", () => {
  const bills = [{ billDate: "2026-12-20", amount: 99, status: "upcoming" }, { billDate: "2026-12-20", amount: 400, status: "failed" }];
  assert.deepEqual(subscriptionPaymentForecast({ ...base, renewalPrice: 800 }, bills, now, end), { count: 1, amount: 99, unknownCount: 0 });
});

test("a confirmed upcoming bill outside the window suppresses a stale planned payment date", () => {
  const bills = [{ billDate: "2027-02-01", amount: 99, status: "upcoming" }];
  assert.deepEqual(subscriptionPaymentForecast({ ...base, renewalPrice: 800 }, bills, now, end), { count: 0, amount: 0, unknownCount: 0 });
});
