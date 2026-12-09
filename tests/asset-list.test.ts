import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { listAssetPage } from "../src/lib/asset-list-service";
import { dailyCost } from "../src/lib/format";

let db: PrismaClient;
let directory: string;
before(async () => {
  directory = mkdtempSync(path.join(tmpdir(), "seesum-asset-list-"));
  const file = path.join(directory, "test.db");
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: { ...process.env, DATABASE_URL: `file:${file}` }, stdio: "pipe" });
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: file }) });
  await db.asset.createMany({ data: Array.from({ length: 60 }, (_, i) => ({ id: `a${i}`, name: `Asset ${i}`, assetCode: `A${i}`, price: 100, purchaseDate: new Date("2026-01-01"), status: "ACTIVE" })) });
  await db.addOn.createMany({ data: [
    { assetId: "a0", name: "counted", amount: 200, includeInCost: true },
    { assetId: "a0", name: "excluded", amount: 9000, includeInCost: false },
  ] });
  await db.maintenanceRecord.create({ data: { assetId: "a0", date: new Date("2026-02-01"), type: "repair", cost: 50, includeInCost: true } });
  await db.asset.create({ data: { id: "sub", assetCode: "SUB", name: "Subscription", isSubscription: true, price: 9999 } });
});
after(async () => { await db?.$disconnect(); rmSync(directory, { recursive: true, force: true }); });

test("资产跨页摘要覆盖完整筛选集合，日均排序包含附加项和维护成本", async () => {
  const where = { isSubscription: false, deletedAt: null };
  const first = await listAssetPage(where, "daily-desc", { page: 1, pageSize: 48 }, db);
  const second = await listAssetPage(where, "daily-desc", { page: 2, pageSize: 48 }, db);
  assert.equal(first.total, 60);
  assert.equal(first.items.length, 48);
  assert.equal(second.items.length, 12);
  assert.deepEqual(first.summary, second.summary);
  assert.equal(first.summary.amount, 6000);
  assert.equal(first.summary.activeCount, 60);
  assert.equal(first.items[0].id, "a0");
  assert.deepEqual(first.items[0].costTotals, { addOnsIncluded: 200, maintenanceIncluded: 50 });
  assert.equal("addOns" in first.items[0], false);
  assert.equal("maintenanceRecords" in first.items[0], false);
  assert.equal(new Set([...first.items, ...second.items].map(row => row.id)).size, 60);
  assert.equal(dailyCost(first.items[0]), dailyCost({ ...first.items[0], costTotals: undefined, addOns: [{ amount: 200, includeInCost: true }], maintenanceRecords: [{ cost: 50, includeInCost: true }] }));
});

test("状态入口计数排除当前 status，但仍保留名称筛选", async () => {
  await db.asset.createMany({ data: [
    { id: "cnt-active", name: "Cnt Active", assetCode: "CNT-A", price: 100, purchaseDate: new Date("2026-01-01"), status: "ACTIVE" },
    { id: "cnt-retired", name: "Cnt Retired", assetCode: "CNT-R", price: 100, purchaseDate: new Date("2026-01-01"), status: "RETIRED", retiredDate: new Date("2026-02-01") },
    { id: "cnt-sold", name: "Cnt Sold", assetCode: "CNT-S", price: 100, purchaseDate: new Date("2026-01-01"), status: "SOLD", soldDate: new Date("2026-02-01"), soldPrice: 0 },
  ] });
  try {
    const filtered = await listAssetPage(
      { isSubscription: false, deletedAt: null, name: { contains: "Cnt " }, status: "ACTIVE" },
      "purchase-desc",
      { page: 1, pageSize: 48 },
      db
    );
    assert.equal(filtered.total, 1);
    assert.equal(filtered.summary.activeCount, 1);
    // 当前筛选只返回服役中，但状态入口仍显示其他状态的数量。
    assert.deepEqual(filtered.statusCounts, { ACTIVE: 1, RETIRED: 1, SOLD: 1, LOST: 0 });
  } finally {
    await db.asset.deleteMany({ where: { id: { in: ["cnt-active", "cnt-retired", "cnt-sold"] } } });
  }
});

test("缺少购买日期的资产计入数量与金额，但不计入日均汇总且日均返回 null", async () => {
  await db.asset.create({ data: { id: "no-date", name: "No Date", assetCode: "ND", price: 5000, status: "ACTIVE" } });
  try {
    const result = await listAssetPage({ id: "no-date" }, "daily-asc", { page: 1, pageSize: 48 }, db);
    assert.equal(result.total, 1);
    assert.equal(result.summary.amount, 5000);
    assert.equal(result.summary.activeCount, 1);
    assert.equal(result.summary.daily, 0);
    assert.equal(dailyCost(result.items[0]), null);
  } finally {
    await db.asset.delete({ where: { id: "no-date" } });
  }
});

test("筛选和超出范围的分页保持有效", async () => {
  const result = await listAssetPage({ id: "a0" }, "purchase-desc", { page: 100, pageSize: 48 }, db);
  assert.equal(result.page, 1);
  assert.equal(result.total, 1);
  assert.equal(result.summary.amount, 100);
  assert.equal(result.items[0].id, "a0");
});
