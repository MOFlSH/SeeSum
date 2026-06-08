import assert from "node:assert/strict";
import test from "node:test";
import { buildReminderCenterItems, dismissReminderCenterItems } from "./reminder-center";

const today = new Date("2026-06-07T00:00:00.000Z");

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
        nextRenewalDate: new Date("2026-06-10T00:00:00.000Z"),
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
