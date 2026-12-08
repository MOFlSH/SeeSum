import assert from "node:assert/strict";
import test from "node:test";
import { buildReminderCenterItems, dismissReminderCenterItems, reminderCenterStats } from "./reminder-center";

const today = new Date("2026-06-07T00:00:00.000Z");

test("pending bill dates take precedence in renewal reminders, and stopped or paused plans stay hidden", () => {
  const asset = { id: "pending-sub", name: "预付服务", isSubscription: true, status: "ACTIVE", price: 800,
    billingCycle: "CUSTOM", subStatus: "active", nextRenewalDate: "2034-01-01",
    subscriptionBills: [{ billDate: "2026-06-10", amount: 99, status: "upcoming" }] };
  const items = buildReminderCenterItems({ today, assets: [asset], reminders: [] });
  assert.equal(items.length, 1);
  assert.equal(items[0].date.getFullYear(), 2026);
  assert.equal(items[0].date.getMonth(), 5);
  assert.equal(items[0].date.getDate(), 10);
  assert.equal(buildReminderCenterItems({ today, assets: [{ ...asset, renewalMode: "stop" }], reminders: [] }).length, 0);
  assert.equal(buildReminderCenterItems({ today, assets: [{ ...asset, subStatus: "paused" }], reminders: [] }).length, 0);
});

test("buildReminderCenterItems combines subscription renewal, warranty facts, and open reminders", () => {
  const items = buildReminderCenterItems({
    today,
    assets: [
      {
        id: "sub-1",
        name: "云服务",
        isSubscription: true,
        status: "ACTIVE",
        price: 30,
        billingCycle: "MONTHLY",
        nextRenewalDate: new Date("2026-06-10T00:00:00.000Z"),
        subStatus: "active"
      },
      {
        id: "sub-2",
        name: "设计工具",
        isSubscription: true,
        status: "ACTIVE",
        price: 68,
        billingCycle: "YEARLY",
        nextRenewalDate: new Date("2026-06-01T00:00:00.000Z"),
        subStatus: "active"
      },
      {
        id: "asset-1",
        name: "相机",
        isSubscription: false,
        status: "ACTIVE",
        price: 5000,
        warrantyExpireDate: new Date("2026-06-20T00:00:00.000Z")
      }
    ],
    reminders: [
      {
        id: "reminder-1",
        title: "自定义检查",
        type: "CUSTOM",
        date: new Date("2026-06-15T00:00:00.000Z"),
        status: "OPEN",
        asset: { id: "asset-2", name: "耳机" }
      }
    ]
  });

  assert.deepEqual(items.map((item) => item.title), [
    "设计工具 续费已逾期",
    "云服务 即将续费",
    "自定义检查",
    "相机 保修即将到期"
  ]);
  assert.equal(items[0].urgency, "overdue");
  assert.equal(items[1].daysRemaining, 3);
  assert.equal(items[3].typeLabel, "保修到期");
});

test("dismissReminderCenterItems hides acknowledged system reminders but keeps manual reminders", () => {
  const items = buildReminderCenterItems({
    today,
    assets: [
      {
        id: "sub-1",
        name: "云服务",
        isSubscription: true,
        status: "ACTIVE",
        price: 30,
        billingCycle: "MONTHLY",
        nextRenewalDate: new Date("2026-06-01T00:00:00.000Z"),
        subStatus: "active"
      }
    ],
    reminders: [
      {
        id: "reminder-1",
        title: "自定义检查",
        type: "CUSTOM",
        date: new Date("2026-06-15T00:00:00.000Z"),
        status: "OPEN",
        asset: { id: "asset-2", name: "耳机" }
      }
    ]
  });

  const systemKey = items.find((item) => item.source === "system")?.dismissKey;
  assert.ok(systemKey);

  const visibleItems = dismissReminderCenterItems(items, new Set([systemKey]));

  assert.deepEqual(visibleItems.map((item) => item.title), ["自定义检查"]);
});

test("dismissReminderCenterItems does not hide upcoming system facts", () => {
  const items = buildReminderCenterItems({
    today,
    assets: [{
      id: "sub-1",
      name: "云服务",
      isSubscription: true,
      status: "ACTIVE",
      price: 30,
      billingCycle: "MONTHLY",
      nextRenewalDate: new Date("2026-06-10T00:00:00.000Z"),
      subStatus: "active"
    }],
    reminders: []
  });
  const systemKey = items[0]?.dismissKey;
  assert.ok(systemKey);
  assert.equal(dismissReminderCenterItems(items, new Set([systemKey])).length, 1);
});

test("buildReminderCenterItems does not duplicate stored system reminder records", () => {
  const items = buildReminderCenterItems({
    today,
    assets: [{
      id: "sub-1",
      name: "云服务",
      isSubscription: true,
      status: "ACTIVE",
      price: 30,
      billingCycle: "MONTHLY",
      nextRenewalDate: new Date("2026-06-10T00:00:00.000Z"),
      subStatus: "active"
    }],
    reminders: [
      {
        id: "stored-renewal",
        title: "云服务续费",
        type: "SUBSCRIPTION_RENEWAL",
        date: new Date("2026-06-07T00:00:00.000Z"),
        status: "OPEN",
        asset: { id: "sub-1", name: "云服务" }
      },
      {
        id: "maintenance-1",
        title: "清洁镜头",
        type: "MAINTENANCE",
        date: new Date("2026-06-15T00:00:00.000Z"),
        status: "OPEN",
        asset: { id: "sub-1", name: "云服务" }
      }
    ]
  });

  assert.deepEqual(items.map((item) => item.title), ["云服务 即将续费", "清洁镜头"]);
});

test("reminderCenterStats follows the visible reminder collection", () => {
  const items = buildReminderCenterItems({
    today,
    assets: [],
    reminders: [
      { id: "overdue", title: "逾期", type: "CUSTOM", date: new Date("2026-06-06T00:00:00.000Z"), status: "OPEN" },
      { id: "today", title: "今天", type: "CUSTOM", date: today, status: "OPEN" },
      { id: "upcoming", title: "即将到期", type: "CUSTOM", date: new Date("2026-06-20T00:00:00.000Z"), status: "OPEN" },
      { id: "later", title: "较远", type: "CUSTOM", date: new Date("2026-08-01T00:00:00.000Z"), status: "OPEN" }
    ]
  });

  assert.deepEqual(reminderCenterStats(items), { total: 4, overdue: 1, today: 1, upcoming: 1 });
});
