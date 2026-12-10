import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { prepareIsolatedDatabase } from "./fixtures/isolated-db";

let database: ReturnType<typeof prepareIsolatedDatabase>;
let prisma: (typeof import("../src/lib/prisma"))["prisma"];
let summaryRoute: typeof import("../src/app/api/reminders/summary/route");
let reminderCenter: typeof import("../src/lib/reminder-center");
let buildSubscriptionReminderFacts: (typeof import("../src/lib/subscription-reminders"))["buildSubscriptionReminderFacts"];

const utc = (day: string) => new Date(`${day}T00:00:00.000Z`);
const inDays = (days: number) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date;
};

before(async () => {
  database = prepareIsolatedDatabase("reminder-summary");
  ({ prisma } = await import("../src/lib/prisma"));
  summaryRoute = await import("../src/app/api/reminders/summary/route");
  reminderCenter = await import("../src/lib/reminder-center");
  ({ buildSubscriptionReminderFacts } = await import("../src/lib/subscription-reminders"));
});

after(async () => {
  await prisma?.$disconnect();
  database?.cleanup();
});

beforeEach(async () => {
  await prisma.reminder.deleteMany();
  await prisma.asset.deleteMany();
  // 停止续费但权益 5 天后到期
  await prisma.asset.create({ data: {
    id: "sub-coverage", assetCode: "R1", name: "设计协作套件", isSubscription: true,
    status: "ACTIVE", subStatus: "active", price: 128, billingCycle: "MONTHLY",
    purchaseDate: inDays(-60), nextRenewalDate: inDays(5), serviceExpiresAt: inDays(5),
    renewalMode: "stop", autoRenew: false
  } });
  // 仍在自动续费，12 天后付款
  await prisma.asset.create({ data: {
    id: "sub-renewal", assetCode: "R2", name: "笔记工具", isSubscription: true,
    status: "ACTIVE", subStatus: "active", price: 30, billingCycle: "MONTHLY",
    purchaseDate: inDays(-200), nextRenewalDate: inDays(12), serviceExpiresAt: inDays(12),
    renewalMode: "auto", autoRenew: true, renewalPrice: 30
  } });
});

test("侧栏提醒数量来自同一套规则，包含停止续费后的权益到期", async () => {
  const response = await summaryRoute.GET();
  const body = await response.json() as { items: Array<{ id: string; typeLabel: string; title: string }> };

  assert.equal(body.items.length, 2);
  assert.deepEqual(body.items.map((item) => item.typeLabel).sort(), ["权益到期", "订阅续费"].sort());
  const coverage = body.items.find((item) => item.typeLabel === "权益到期");
  assert.ok(coverage);
  assert.match(coverage.title, /权益到期/);
});

test("接口的权益事实与提醒中心页面的构建结果一致", async () => {
  const assets = await prisma.asset.findMany({
    where: { deletedAt: null },
    select: {
      id: true, name: true, isSubscription: true, status: true, price: true, billingCycle: true,
      nextRenewalDate: true, serviceExpiresAt: true, renewalMode: true, renewalPrice: true,
      autoRenew: true, purchaseDate: true, warrantyExpireDate: true, subStatus: true,
      subscriptionBills: { where: { status: "upcoming" }, select: { billDate: true, amount: true, status: true } }
    }
  });
  const expected = reminderCenter.buildReminderCenterItems({ assets, reminders: [] });
  const response = await summaryRoute.GET();
  const actual = (await response.json() as { items: Array<{ id: string }> }).items;

  assert.deepEqual(actual.map((item) => item.id), expected.map((item) => item.id));

  const coverage = buildSubscriptionReminderFacts(assets.find((asset) => asset.id === "sub-coverage")!, new Date());
  assert.ok(coverage.coverage, "停止续费的订阅仍应产生权益到期事实");
  assert.equal(coverage.payment, null);
});
