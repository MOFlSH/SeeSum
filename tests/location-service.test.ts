import assert from "node:assert/strict";
import { before, beforeEach, after, test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { getLocationsOverview, listLocationAssets, matchLocationAssets, moveLocationAssets } from "../src/lib/location-service";
import { getTaxonomyOverview } from "../src/lib/taxonomy-service";

let db: PrismaClient;
let directory: string;
before(() => {
  directory = mkdtempSync(path.join(tmpdir(), "seesum-locations-"));
  const file = path.join(directory, "test.db");
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: { ...process.env, DATABASE_URL: `file:${file}` }, stdio: "pipe" });
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: file }) });
});
beforeEach(async () => {
  await db.asset.deleteMany(); await db.location.deleteMany(); await db.category.deleteMany(); await db.tag.deleteMany();
  await db.location.create({ data: { id: "root", name: "Home" } });
  await db.location.create({ data: { id: "child", name: "Room", parentId: "root" } });
  await db.location.create({ data: { id: "leaf", name: "Box", parentId: "child" } });
  await db.location.create({ data: { id: "other", name: "Office" } });
  await db.asset.createMany({ data: [
    { id: "a", assetCode: "A", name: "Laptop", price: 100, locationId: "root" },
    { id: "b", assetCode: "B", name: "Retired", price: 20, status: "RETIRED", locationId: "child" },
    { id: "c", assetCode: "C", name: "Needle camera", price: 30, locationId: "leaf" },
    { id: "sold", assetCode: "S", name: "Sold", price: 200, status: "SOLD", locationId: "child" },
    { id: "lost", assetCode: "L", name: "Lost", price: 300, status: "LOST", locationId: "root" },
    { id: "sub", assetCode: "SUB", name: "Subscription", price: 999, isSubscription: true, locationId: "root" },
    { id: "deleted", assetCode: "DEL", name: "Deleted", price: 888, deletedAt: new Date(), locationId: "root" },
    { id: "unset", assetCode: "U", name: "Unset", price: 40 },
    { id: "unset-sub", assetCode: "US", name: "Unset sub", isSubscription: true },
  ] });
});
after(async () => { await db?.$disconnect(); rmSync(directory, { recursive: true, force: true }); });

test("位置概览只返回分组统计，树汇总排除订阅和已删除资产", async () => {
  const result = await getLocationsOverview(db);
  const root = result.locations.find(row => row.id === "root")!;
  assert.equal(root.directAssetCount, 2);
  assert.equal(root.totalAssetCount, 5);
  assert.equal(root.directAssetValue, 100);
  assert.equal(root.totalAssetValue, 150);
  assert.deepEqual(result.summary, { locationCount: 4, usedLocationCount: 3, unsetAssetCount: 1, locatedAssetValue: 150 });
  assert.equal("unsetAssets" in result, false);
  assert.ok(result.locations.every(row => !("assets" in row) && !("totalAssets" in row)));
});

test("位置分页读取完整子树，排序稳定、超范围页码纠正，未设置位置排除订阅", async () => {
  const first = await listLocationAssets("root", true, { page: 1, pageSize: 3 }, db);
  const second = await listLocationAssets("root", true, { page: 2, pageSize: 3 }, db);
  assert.equal(first.total, 5); assert.equal(first.assets.length, 3); assert.equal(second.assets.length, 2);
  assert.equal(new Set([...first.assets, ...second.assets].map(row => row.id)).size, 5);
  assert.ok([...first.assets, ...second.assets].every(row => !["sub", "deleted"].includes(row.id)));
  assert.equal((await listLocationAssets("root", false, { page: 999, pageSize: 48 }, db)).page, 1);
  assert.equal((await listLocationAssets("unset", true, { page: 1, pageSize: 48 }, db)).total, 1);
  assert.deepEqual(await matchLocationAssets("Needle", db), { matchedLocationIds: ["leaf"] });
  await assert.rejects(listLocationAssets("missing", false, { page: 1, pageSize: 48 }, db));
});

test("清空位置跨越所有分页，保留子位置、订阅和回收站，失败移动不改数据", async () => {
  await db.asset.createMany({ data: Array.from({ length: 53 }, (_, i) => ({ id: `extra-${i}`, assetCode: `E-${i}`, name: `Extra ${i}`, locationId: "root" })) });
  await assert.rejects(moveLocationAssets({ sourceLocationId: "root", locationId: "missing" }, db));
  assert.equal(await db.asset.count({ where: { locationId: "root" } }), 57);
  assert.equal((await moveLocationAssets({ sourceLocationId: "root", locationId: null }, db)).movedCount, 55);
  assert.equal(await db.asset.count({ where: { locationId: "root" } }), 2);
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "b" } })).locationId, "child");
  assert.equal((await moveLocationAssets({ assetIds: ["sub", "deleted", "a"], locationId: "other" }, db)).movedCount, 1);
});

test("分类数据库聚合保留成本与标签口径，忽略不计入费用和回收站费用", async () => {
  await db.category.create({ data: { id: "category", name: "Devices" } });
  await db.tag.create({ data: { id: "tag", name: "Tagged" } });
  await db.asset.updateMany({ where: { id: { in: ["a", "sub", "deleted"] } }, data: { categoryId: "category" } });
  await db.assetTag.createMany({ data: ["a", "sub", "deleted"].map(assetId => ({ assetId, tagId: "tag" })) });
  await db.addOn.createMany({ data: [
    { assetId: "a", name: "Counted", amount: 20, includeInCost: true },
    { assetId: "a", name: "Ignored", amount: 1000, includeInCost: false },
    { assetId: "deleted", name: "Deleted cost", amount: 500, includeInCost: true },
  ] });
  await db.maintenanceRecord.createMany({ data: [
    { assetId: "a", type: "repair", date: new Date(), cost: 30, includeInCost: true },
    { assetId: "sub", type: "repair", date: new Date(), cost: 40, includeInCost: true },
    { assetId: "a", type: "repair", date: new Date(), cost: 1000, includeInCost: false },
  ] });
  const result = await getTaxonomyOverview(db);
  assert.equal(result.categories[0].assetCount, 2);
  assert.equal(result.categories[0].totalCost, 1189);
  assert.equal(result.tags[0].assetCount, 2);
  assert.equal(result.summary.uncategorizedAssetCount, 6);
});
