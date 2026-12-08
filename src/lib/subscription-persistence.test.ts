import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

let directory: string;
let db: typeof import("./prisma").prisma;
let service: typeof import("./subscription-service").SubscriptionService;
const originalDatabase = process.env.DATABASE_URL;

before(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "seesum-subscriptions-"));
  process.env.DATABASE_URL = `file:${path.join(directory, "test.db")}`;
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: process.env });
  db = (await import("./prisma")).prisma;
  service = (await import("./subscription-service")).SubscriptionService;
});

after(async () => {
  await db?.$disconnect();
  if (directory) await rm(directory, { recursive: true, force: true });
  if (originalDatabase === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabase;
});

async function create(extra = {}) {
  return service.create({ name: "测试预付服务", price: 800, startDate: "2024-01-01", billingCycle: "CUSTOM", ...extra });
}

async function pay(id: string, amount: number, start: string, end: string) {
  return service.addBill(id, { amount, status: "paid", billDate: start, periodStart: start, periodEnd: end });
}

test("reading details preserves edited reference price and updatedAt", async () => {
  const sub = await create();
  await pay(sub.id, 800, "2024-01-01", "2032-01-01");
  await service.update(sub.id, { price: 999 });
  const before = await db.asset.findUniqueOrThrow({ where: { id: sub.id } });
  const read = await service.getById(sub.id);
  const after = await db.asset.findUniqueOrThrow({ where: { id: sub.id } });
  assert.equal(read?.price, 999);
  assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime());
  assert.equal(read?.renewalPrice, null);
});

test("deleting the newest paid period rolls derived dates back, including the final bill", async () => {
  const sub = await create();
  await pay(sub.id, 115, "2024-01-01", "2025-01-01");
  const latest = await pay(sub.id, 800, "2025-01-01", "2033-01-01");
  const bill = latest.bills.find(b => b.amount === 800)!;
  const result = await service.deleteBill(sub.id, bill.id);
  assert.equal(result.serviceExpiresAt?.slice(0, 10), "2025-01-01");
  assert.equal(result.nextRenewalDate?.slice(0, 10), "2025-01-01");
  assert.equal(result.metrics.totalSpent, 115);
  assert.equal(result.price, 800);
  const empty = await service.deleteBill(sub.id, result.bills[0].id);
  assert.equal(empty.serviceExpiresAt, null);
  assert.equal(empty.nextRenewalDate, null);
  assert.equal(empty.metrics.hasPaidBills, false);
});

test("refunding a service period restores manually confirmed coverage and keeps a separate payment date", async () => {
  const sub = await create({ serviceExpiresAt: "2027-01-01", nextRenewalDate: "2026-12-20", renewalPrice: 160 });
  const paid = await pay(sub.id, 800, "2027-01-01", "2035-01-01");
  assert.equal(paid.serviceExpirySource, "bill");
  assert.equal(paid.nextRenewalDate?.slice(0, 10), "2026-12-20");
  const refunded = await service.updateBill(sub.id, paid.bills[0].id, { status: "refunded" });
  assert.equal(refunded.serviceExpiresAt?.slice(0, 10), "2027-01-01");
  assert.equal(refunded.serviceExpirySource, "manual");
  assert.equal(refunded.renewalPrice, 160);
});

test("resubmitting unchanged dates preserves bill provenance", async () => {
  const sub = await create();
  const paid = await pay(sub.id, 800, "2024-01-01", "2032-01-01");
  const edited = await service.update(sub.id, { name: "仅编辑名称", serviceExpiresAt: paid.serviceExpiresAt, nextRenewalDate: paid.nextRenewalDate });
  assert.equal(edited.serviceExpirySource, "bill");
  const deleted = await service.deleteBill(sub.id, paid.bills[0].id);
  assert.equal(deleted.serviceExpiresAt, null);
  assert.equal(deleted.nextRenewalDate, null);
});

test("historical bills without coverage never move dates or change quotes", async () => {
  const sub = await create({ serviceExpiresAt: "2034-01-01", renewalPrice: 200 });
  const result = await service.addBill(sub.id, { amount: 20, billDate: "2024-01-01" });
  assert.equal(result.serviceExpiresAt?.slice(0, 10), "2034-01-01");
  assert.equal(result.price, 800);
  assert.equal(result.renewalPrice, 200);
  assert.equal(result.nextRenewalDate, null);
});

test("stopping renewal preserves service status, paid coverage and history", async () => {
  const sub = await create({ serviceExpiresAt: "2034-01-01", renewalMode: "auto" });
  const result = await service.update(sub.id, { renewalMode: "stop" });
  assert.equal(result.status, "active");
  assert.equal(result.autoRenew, false);
  assert.equal(result.serviceExpiresAt?.slice(0, 10), "2034-01-01");
});

test("creation records payment only with explicit confirmation and an actual payment date", async () => {
  const without = await create();
  assert.equal(without.subscriptionBills.length, 0);
  const withBill = await create({ createInitialBill: true, firstBillDate: "2023-12-20", serviceExpiresAt: "2025-01-01" });
  assert.equal(withBill.subscriptionBills[0].billDate.toISOString().slice(0, 10), "2023-12-20");
  assert.equal(withBill.purchaseDate?.toISOString().slice(0, 10), "2024-01-01");
  await assert.rejects(() => create({ createInitialBill: true, firstBillDate: "2026-02-30" }));
  await assert.rejects(() => create({ serviceExpiresAt: "2023-01-01" }));
});

test("both SQLite initialization scripts preserve legacy dates, amounts and migration provenance", async () => {
  const legacy = await db.asset.create({ data: {
    assetCode: "SUB-LEGACY", name: "旧订阅", isSubscription: true, price: 800,
    nextRenewalDate: new Date("2034-01-01"),
    subscriptionBills: { create: { amount: 800, billDate: new Date("2024-01-01"), periodStart: new Date("2026-01-01"), periodEnd: new Date("2034-01-01") } }
  } });
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: process.env });
  execFileSync(process.execPath, ["--import", "tsx", "prisma/init-db.ts"], { env: process.env });
  const migrated = await db.asset.findUniqueOrThrow({ where: { id: legacy.id } });
  assert.equal(migrated.serviceExpirySource, "bill");
  assert.equal(migrated.renewalDateSource, "bill");
  assert.equal(migrated.serviceExpiresAt?.toISOString().slice(0, 10), "2034-01-01");
  assert.equal(migrated.renewalPrice, null);
  assert.equal(migrated.price, 800);
});
