import assert from "node:assert/strict";
import test from "node:test";
import { matchesSubscriptionListFilters } from "../src/lib/subscription-list-filter";
import {
  isServiceCoverageEnded,
  isSubscriptionPaymentOverdue,
  isSubscriptionServiceStopped,
  matchesSubscriptionStatusFilter,
  subscriptionServiceActions,
  subscriptionServiceState,
  subscriptionStatusTone,
  subscriptionStatusLabel
} from "../src/lib/subscription-state";

const now = new Date(2026, 11, 8); // 2026-12-08 本地日历
const day = (month: number, date: number) => new Date(2026, month - 1, date);
const base = {
  status: "ACTIVE",
  subStatus: "active",
  billingCycle: "MONTHLY",
  renewalMode: "auto",
  purchaseDate: day(1, 5)
};

const overdueOnly = { ...base, nextRenewalDate: day(12, 1), serviceExpiresAt: day(12, 31) };
const expiredOnly = { ...base, nextRenewalDate: day(12, 30), serviceExpiresAt: day(12, 1) };

test("付款逾期与权益到期分开表达：付款已过不代表权益结束", () => {
  assert.equal(isSubscriptionPaymentOverdue(overdueOnly, [], now), true);
  assert.equal(isServiceCoverageEnded(overdueOnly, now), false);
  assert.equal(matchesSubscriptionStatusFilter(overdueOnly, "OVERDUE", now), true);
  assert.equal(matchesSubscriptionStatusFilter(overdueOnly, "EXPIRED", now), false);

  assert.equal(isSubscriptionPaymentOverdue(expiredOnly, [], now), false);
  assert.equal(isServiceCoverageEnded(expiredOnly, now), true);
  assert.equal(matchesSubscriptionStatusFilter(expiredOnly, "OVERDUE", now), false);
  assert.equal(matchesSubscriptionStatusFilter(expiredOnly, "EXPIRED", now), true);
});

test("权益到期按自然日判断：当天不算到期，昨天算到期", () => {
  const today = { ...base, serviceExpiresAt: now };
  const yesterday = { ...base, serviceExpiresAt: day(12, 7) };
  const tomorrow = { ...base, serviceExpiresAt: day(12, 9) };
  assert.equal(isServiceCoverageEnded(today, now), false);
  assert.equal(isServiceCoverageEnded(yesterday, now), true);
  assert.equal(isServiceCoverageEnded(tomorrow, now), false);

  assert.equal(isSubscriptionPaymentOverdue({ ...base, nextRenewalDate: now }, [], now), false);
  assert.equal(isSubscriptionPaymentOverdue({ ...base, nextRenewalDate: day(12, 7) }, [], now), true);
});

test("停止续费后权益到期仍能被「已过期」筛选命中", () => {
  const stopped = { ...base, renewalMode: "stop", serviceExpiresAt: day(12, 1) };
  assert.equal(isServiceCoverageEnded(stopped, now), true);
  assert.equal(matchesSubscriptionStatusFilter(stopped, "EXPIRED", now), true);
  assert.equal(matchesSubscriptionStatusFilter(stopped, "OVERDUE", now), false);
  assert.equal(matchesSubscriptionStatusFilter(stopped, "ACTIVE", now), true);
  assert.equal(matchesSubscriptionStatusFilter(stopped, "RETIRED", now), false);
});

test("暂停、取消、未开始、买断与永久权益按各自语义处理", () => {
  const paused = { ...base, subStatus: "paused", serviceExpiresAt: day(12, 1) };
  assert.equal(matchesSubscriptionStatusFilter(paused, "EXPIRED", now), false);
  assert.equal(matchesSubscriptionStatusFilter(paused, "RETIRED", now), true);
  assert.equal(matchesSubscriptionStatusFilter(paused, "ACTIVE", now), false);

  const cancelledEnded = { ...base, subStatus: "cancelled", serviceExpiresAt: day(12, 1) };
  const cancelledRunning = { ...base, subStatus: "cancelled", serviceExpiresAt: day(12, 31) };
  assert.equal(matchesSubscriptionStatusFilter(cancelledEnded, "EXPIRED", now), true);
  assert.equal(matchesSubscriptionStatusFilter(cancelledEnded, "RETIRED", now), false);
  assert.equal(matchesSubscriptionStatusFilter(cancelledRunning, "EXPIRED", now), false);
  assert.equal(matchesSubscriptionStatusFilter(cancelledRunning, "RETIRED", now), true);

  const notStarted = { ...base, purchaseDate: day(12, 20), serviceExpiresAt: day(12, 1) };
  assert.equal(matchesSubscriptionStatusFilter(notStarted, "NOT_STARTED", now), true);
  assert.equal(matchesSubscriptionStatusFilter(notStarted, "EXPIRED", now), false);

  const buyout = { ...base, billingCycle: "ONE_TIME", renewalMode: "manual", serviceExpiresAt: day(12, 1) };
  const lifetime = { ...base, subStatus: "lifetime", renewalMode: "manual", serviceExpiresAt: day(12, 1) };
  for (const permanent of [buyout, lifetime]) {
    assert.equal(matchesSubscriptionStatusFilter(permanent, "EXPIRED", now), false);
    assert.equal(matchesSubscriptionStatusFilter(permanent, "OVERDUE", now), false);
    assert.equal(matchesSubscriptionStatusFilter(permanent, "ACTIVE", now), false);
  }
  assert.equal(matchesSubscriptionStatusFilter(buyout, "RETIRED", now), false);
});

test("明确的 expired 业务状态即使权益日期在未来也算已过期", () => {
  const manualExpired = { ...base, subStatus: "expired", serviceExpiresAt: day(12, 31) };
  assert.equal(matchesSubscriptionStatusFilter(manualExpired, "EXPIRED", now), true);
  assert.equal(subscriptionStatusLabel(manualExpired, now), "已到期");
});

test("待付账单优先于预计付款日期，决定付款是否逾期", () => {
  const futureBill = { ...base, nextRenewalDate: day(12, 1) };
  assert.equal(isSubscriptionPaymentOverdue(futureBill, [{ billDate: day(12, 9), amount: 99, status: "upcoming" }], now), false);
  assert.equal(isSubscriptionPaymentOverdue(futureBill, [{ billDate: day(12, 7), amount: 99, status: "upcoming" }], now), true);
  assert.equal(isSubscriptionPaymentOverdue(futureBill, [{ billDate: day(12, 7), amount: 99, status: "paid" }], now), true);
});

test("列表本地筛选：周期、续费模式与状态可以自由组合", () => {
  const monthlyAuto = {
    status: "ACTIVE", subStatus: "active", billingCycle: "MONTHLY", renewalMode: "auto",
    purchaseDate: day(1, 5), nextRenewalDate: day(12, 30), renewalPrice: 30
  };
  assert.equal(matchesSubscriptionListFilters(monthlyAuto, { status: "", billingCycle: "MONTHLY", autoRenew: "true" }), true);
  assert.equal(matchesSubscriptionListFilters(monthlyAuto, { status: "", billingCycle: "YEARLY", autoRenew: "" }), false);
  assert.equal(matchesSubscriptionListFilters(monthlyAuto, { status: "ACTIVE", billingCycle: "", autoRenew: "" }), true);
  assert.equal(matchesSubscriptionListFilters(monthlyAuto, { status: "EXPIRED", billingCycle: "", autoRenew: "" }), false);
  // 一次性买断不参与续费模式筛选，空周期按「未填写」匹配
  assert.equal(matchesSubscriptionListFilters({ ...monthlyAuto, billingCycle: "ONE_TIME" }, { status: "", billingCycle: "", autoRenew: "false" }), false);
  assert.equal(matchesSubscriptionListFilters({ ...monthlyAuto, billingCycle: null }, { status: "", billingCycle: "UNKNOWN", autoRenew: "" }), true);
  // 暂停中但仍保存 auto 模式的记录，不进入「自动续费」也不进入「手动续费」
  const pausedAuto = { ...monthlyAuto, subStatus: "paused", status: "RETIRED" };
  assert.equal(matchesSubscriptionListFilters(pausedAuto, { status: "", billingCycle: "", autoRenew: "true" }), false);
  assert.equal(matchesSubscriptionListFilters(pausedAuto, { status: "", billingCycle: "", autoRenew: "false" }), false);
  assert.equal(matchesSubscriptionListFilters(pausedAuto, { status: "RETIRED", billingCycle: "", autoRenew: "" }), true);
});

test("未开始与永久权益没有暂停/恢复，旧记录直接给出恢复", () => {
  const future = { ...base, purchaseDate: day(12, 20) };
  assert.equal(subscriptionServiceState(future, now), "scheduled");
  assert.deepEqual(subscriptionServiceActions(future, now), { canPause: false, canResume: false });

  const legacyRetired = { status: "RETIRED", subStatus: null, billingCycle: "MONTHLY", purchaseDate: day(1, 5) };
  assert.deepEqual(subscriptionServiceActions(legacyRetired, now), { canPause: false, canResume: true });

  assert.deepEqual(subscriptionServiceActions({ ...base }, now), { canPause: true, canResume: false });

  const buyout = { ...base, billingCycle: "ONE_TIME" };
  assert.deepEqual(subscriptionServiceActions(buyout, now), { canPause: true, canResume: false });
  assert.deepEqual(subscriptionServiceActions({ ...buyout, status: "RETIRED" }, now), { canPause: false, canResume: true });

  const lifetime = { ...base, subStatus: "lifetime" };
  assert.deepEqual(subscriptionServiceActions(lifetime, now), { canPause: false, canResume: false });
  assert.deepEqual(subscriptionServiceActions({ ...legacyRetired, subStatus: "lifetime" }, now), { canPause: false, canResume: false });
});

test("状态语气与状态标签同源，旧记录不会显示成「已过期」的语气", () => {
  const legacyRetired = { status: "RETIRED", subStatus: null, billingCycle: "MONTHLY", purchaseDate: day(1, 5) };
  assert.equal(subscriptionStatusLabel(legacyRetired, now), "已停用");
  assert.equal(subscriptionStatusTone(legacyRetired, now), "muted");

  assert.equal(subscriptionStatusTone({ ...base }, now), "active");
  assert.equal(subscriptionStatusTone({ ...base, subStatus: "trialing" }, now), "trialing");
  assert.equal(subscriptionStatusTone({ ...base, subStatus: "paused", status: "RETIRED" }, now), "muted");
  assert.equal(subscriptionStatusTone({ ...base, subStatus: "cancelled", status: "RETIRED" }, now), "muted");
  assert.equal(subscriptionStatusTone({ ...base, subStatus: "lifetime" }, now), "permanent");
  assert.equal(subscriptionStatusTone({ ...base, serviceExpiresAt: day(12, 1) }, now), "expired");
  assert.equal(subscriptionStatusTone({ ...base, purchaseDate: day(12, 20) }, now), "muted");
  assert.equal(subscriptionStatusTone({ ...base, billingCycle: "ONE_TIME" }, now), "active");
  assert.equal(subscriptionStatusTone({ ...base, billingCycle: "ONE_TIME", status: "RETIRED" }, now), "muted");
});

test("旧记录：资产状态已停用而业务状态为空时按已停用处理，并提供恢复入口", () => {
  // 旧版数据只写了 asset.status，subStatus 为空；卡片标签显示「已停用」，操作必须是「恢复」
  const legacy = { status: "RETIRED", subStatus: null, billingCycle: "MONTHLY", purchaseDate: day(1, 5) };
  assert.equal(subscriptionStatusLabel(legacy, now), "已停用");
  assert.equal(subscriptionServiceState(legacy, now), "stopped");
  assert.equal(matchesSubscriptionStatusFilter(legacy, "RETIRED", now), true);
  assert.equal(matchesSubscriptionStatusFilter(legacy, "ACTIVE", now), false);

  // 正常在用、暂停、买断与永久权益的状态判定
  assert.equal(subscriptionServiceState({ ...base }, now), "in-use");
  assert.equal(subscriptionServiceState({ ...base, subStatus: "paused", status: "RETIRED" }, now), "stopped");
  assert.equal(subscriptionServiceState({ ...base, billingCycle: "ONE_TIME" }, now), "permanent");
  assert.equal(subscriptionServiceState({ ...base, billingCycle: "ONE_TIME", status: "RETIRED" }, now), "stopped");
  assert.equal(subscriptionServiceState({ ...base, subStatus: "lifetime" }, now), "permanent");
});

test("已过期与已停用互斥，且每个订阅至少落在一个状态分组中", () => {
  const running = { ...base, serviceExpiresAt: day(12, 31) };
  const expiredByDate = { ...base, serviceExpiresAt: day(12, 1) };
  const paused = { ...base, subStatus: "paused" };
  const cancelledRunning = { ...base, subStatus: "cancelled", serviceExpiresAt: day(12, 31) };
  const list = [running, expiredByDate, paused, cancelledRunning];

  for (const sub of list) {
    const hits = ["ACTIVE", "EXPIRED", "RETIRED"].filter((filter) => matchesSubscriptionStatusFilter(sub, filter, now));
    assert.ok(hits.length >= 1, "每个订阅都应能在状态筛选中被找到");
    assert.ok(!(hits.includes("EXPIRED") && hits.includes("RETIRED")), "已过期与已停用不能同时命中");
  }

  // 「订阅中」表达业务状态，「已过期」表达权益期限：权益刚过、业务状态仍在用的订阅会同时出现在两者中。
  assert.deepEqual(
    ["ACTIVE", "EXPIRED", "RETIRED"].filter((filter) => matchesSubscriptionStatusFilter(expiredByDate, filter, now)),
    ["ACTIVE", "EXPIRED"]
  );
});
