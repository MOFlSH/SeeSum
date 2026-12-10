import assert from "node:assert/strict";
import test from "node:test";
import { buildDashboardRecentItems } from "../src/lib/dashboard-recent-items";
import { buildReminderCenterItems, dismissReminderCenterItems } from "../src/lib/reminder-center";
import { signedDaysBetween } from "../src/lib/date";

const now = new Date(2026, 11, 8);
const day = (month: number, date: number) => new Date(2026, month - 1, date);
const inYear = (year: number, month: number, date: number) => new Date(year, month - 1, date);

function subscription(extra: Record<string, unknown> = {}) {
  return {
    id: "sub", name: "云服务", isSubscription: true, status: "ACTIVE", subStatus: "active",
    billingCycle: "YEARLY", price: 800, renewalMode: "stop", purchaseDate: day(1, 1),
    serviceExpiresAt: day(12, 13), ...extra
  } as Parameters<typeof buildReminderCenterItems>[0]["assets"][number] & Record<string, unknown>;
}

function both(subscriptionSource: ReturnType<typeof subscription>) {
  const dashboard = buildDashboardRecentItems({ now, assets: [], subscriptions: [subscriptionSource] }).items;
  const center = buildReminderCenterItems({ today: now, assets: [subscriptionSource], reminders: [] });
  return { dashboard, center };
}

test("停止续费后权益到期：首页与提醒中心输出同一条权益事项", () => {
  const { dashboard, center } = both(subscription());

  assert.equal(dashboard.length, 1);
  assert.equal(center.length, 1);
  assert.equal(dashboard[0].type, "权益到期");
  assert.equal(center[0].typeLabel, "权益到期");
  assert.equal(dashboard[0].daysRemaining, 5);
  assert.equal(center[0].daysRemaining, 5);
  assert.equal(dashboard[0].date, "2026-12-13");
  assert.equal(signedDaysBetween(center[0].date, dashboard[0].date), 0);
  assert.equal(center[0].href, "/assets/sub");
  assert.ok(center[0].dismissKey);
});

test("付款日与权益日不同时分别表达，同一天只保留付款", () => {
  const separate = both(subscription({ renewalMode: "manual", nextRenewalDate: day(12, 20), serviceExpiresAt: day(12, 13) }));
  assert.equal(separate.dashboard.length, 2);
  assert.equal(separate.center.length, 2);
  assert.deepEqual([...separate.dashboard.map((item) => item.type)].sort(), ["即将续费", "权益到期"].sort());
  assert.deepEqual([...separate.center.map((item) => item.typeLabel)].sort(), ["订阅续费", "权益到期"].sort());

  const sameDay = both(subscription({ renewalMode: "manual", nextRenewalDate: day(12, 13), serviceExpiresAt: day(12, 13) }));
  assert.equal(sameDay.dashboard.length, 1);
  assert.equal(sameDay.center.length, 1);
  assert.equal(sameDay.dashboard[0].type, "即将续费");
  assert.equal(sameDay.center[0].typeLabel, "订阅续费");
});

test("权益展示窗口：30 天内保留，到期后 7 天保留，超出则两边同时隐藏", () => {
  const atThirty = both(subscription({ serviceExpiresAt: inYear(2027, 1, 7) }));
  assert.equal(atThirty.dashboard.length, 1);
  assert.equal(atThirty.center.length, 1);

  const atThirtyOne = both(subscription({ serviceExpiresAt: inYear(2027, 1, 8) }));
  assert.equal(atThirtyOne.dashboard.length, 0);
  assert.equal(atThirtyOne.center.length, 0);

  const retentionEdge = both(subscription({ serviceExpiresAt: day(12, 1) }));
  assert.equal(retentionEdge.dashboard.length, 1);
  assert.equal(retentionEdge.center.length, 1);
  assert.equal(retentionEdge.center[0].statusLabel, "已到期 7 天");

  const beyondRetention = both(subscription({ serviceExpiresAt: day(11, 30) }));
  assert.equal(beyondRetention.dashboard.length, 0);
  assert.equal(beyondRetention.center.length, 0);
});

test("付款逾期事项在两边都保留，并各自表达为逾期", () => {
  const { dashboard, center } = both(subscription({
    renewalMode: "auto", nextRenewalDate: day(12, 5), serviceExpiresAt: day(12, 5)
  }));

  assert.equal(dashboard.length, 1);
  assert.equal(center.length, 1);
  assert.equal(dashboard[0].type, "续费逾期");
  assert.equal(center[0].urgency, "overdue");
  assert.match(center[0].title, /续费已逾期/);
});

test("暂停、已标记过期与已删除订阅都不再产生新的权益事项", () => {
  for (const extra of [{ subStatus: "paused" }, { subStatus: "expired" }, { deletedAt: day(12, 1) }]) {
    const { dashboard, center } = both(subscription(extra));
    assert.equal(dashboard.length, 0, JSON.stringify(extra));
    assert.equal(center.length, 0, JSON.stringify(extra));
  }
});

test("已知悉只隐藏系统事项，不会删除订阅或用户提醒", () => {
  const source = subscription({ serviceExpiresAt: day(12, 1) });
  const items = buildReminderCenterItems({ today: now, assets: [source], reminders: [
    { id: "manual", title: "清理账号", type: "CUSTOM", date: day(12, 9), status: "OPEN", assetId: "sub" }
  ] });
  const coverage = items.find((item) => item.typeLabel === "权益到期");
  assert.ok(coverage?.dismissKey);

  const visible = dismissReminderCenterItems(items, new Set([coverage.dismissKey]));
  assert.deepEqual(visible.map((item) => item.title), ["清理账号"]);
  // 数据来源没有变化：重新构建后权益事项仍然存在
  const rebuilt = buildReminderCenterItems({ today: now, assets: [source], reminders: [] });
  assert.equal(rebuilt.length, 1);
});
