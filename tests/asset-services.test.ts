import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { createAssetService, mapAssetWriteError } from "../src/lib/asset-service";
import { getAssetDetail } from "../src/lib/asset-detail-service";
import { mapToDTO } from "../src/lib/subscription-service";

let db: PrismaClient;
let directory: string;
let service: ReturnType<typeof createAssetService>;
before(() => {
  directory = mkdtempSync(path.join(tmpdir(), "seesum-asset-services-"));
  const file = path.join(directory, "test.db");
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: { ...process.env, DATABASE_URL: `file:${file}` }, stdio: "pipe" });
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: file }) });
  service = createAssetService(db);
});
beforeEach(async () => {
  await db.asset.deleteMany();
  await db.asset.createMany({ data: [
    { id: "a", assetCode: "A", name: "Asset A", price: 100 },
    { id: "b", assetCode: "B", name: "Asset B" },
    { id: "deleted", assetCode: "D", name: "Deleted", deletedAt: new Date() },
  ] });
});
after(async () => { await db?.$disconnect(); rmSync(directory, { recursive: true, force: true }); });

test("记录新增、更新、删除保持归属保护，附加项兼容标记始终同步", async () => {
  const addOn = await service.saveAddOn("a", { name: "Addon", amount: "30", included: false });
  assert.equal(addOn.includeInCost, false);
  assert.equal(addOn.included, false);
  const edited = await service.saveAddOn("a", { name: "Addon 2", amount: 40, includeInCost: true }, addOn.id);
  assert.equal(edited.includeInCost, true);
  assert.equal(edited.included, true);
  await assert.rejects(service.saveAddOn("b", { name: "Wrong asset", amount: 1 }, addOn.id));
  await assert.rejects(service.deleteAddOn("b", addOn.id));
  assert.equal((await db.addOn.findUniqueOrThrow({ where: { id: addOn.id } })).amount, 40);
  await service.deleteAddOn("a", addOn.id);
  assert.equal(await db.addOn.count(), 0);

  const maintenance = await service.saveMaintenance("a", { type: "repair", cost: "20", date: "2026-03-01", includeInCost: false });
  const updated = await service.saveMaintenance("a", { type: "repair", cost: 30, includeInCost: true }, maintenance.id);
  assert.equal(updated.cost, 30);
  await assert.rejects(service.deleteMaintenance("b", maintenance.id));
  await service.deleteMaintenance("a", maintenance.id);
  assert.equal(await db.maintenanceRecord.count(), 0);
});

test("已删除或不存在的父资产禁止新增、编辑和删除子记录", async () => {
  const row = await service.saveMaintenance("a", { type: "repair", cost: 20 });
  const addOn = await service.saveAddOn("a", { name: "Addon", amount: 10 });
  await service.patch("a", { action: "trash" });
  for (const id of ["a", "deleted", "missing"]) {
    await assert.rejects(service.saveMaintenance(id, { type: "repair", cost: 1 }));
    await assert.rejects(service.saveAddOn(id, { name: "Addon", amount: 1 }));
  }
  await assert.rejects(service.saveMaintenance("a", { type: "repair", cost: 999 }, row.id));
  await assert.rejects(service.deleteMaintenance("a", row.id));
  await assert.rejects(service.deleteAddOn("a", addOn.id));
  assert.equal((await db.maintenanceRecord.findUniqueOrThrow({ where: { id: row.id } })).cost, 20);
});

test("兼容 PATCH 与专用接口执行同一套成本校验", async () => {
  await service.patch("a", { action: "addon", name: "Legacy", amount: 10, included: true });
  await service.patch("a", { action: "maintenance", type: "repair", cost: 20, includeInCost: false });
  assert.equal((await db.addOn.findFirstOrThrow()).includeInCost, true);
  assert.equal((await db.maintenanceRecord.findFirstOrThrow()).includeInCost, false);
  for (const amount of [-1, Infinity, "invalid", true]) {
    await assert.rejects(service.saveAddOn("a", { name: "Bad", amount }));
    await assert.rejects(service.patch("a", { action: "addon", name: "Bad", amount }));
  }
  await assert.rejects(service.saveMaintenance("a", { type: "repair", date: "not-a-date", cost: 1 }));
  await assert.rejects(service.saveMaintenance("a", { type: "repair", date: "2026-02-30", cost: 1 }));
  assert.equal(await db.addOn.count(), 1);
});

test("状态、目标和封面 PATCH 保留删除状态保护，回收与恢复幂等", async () => {
  await service.patch("a", { action: "targetDailyCost", targetDailyCost: "3" });
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "a" } })).targetValue, 3);
  await service.patch("a", { action: "targetDailyCost", targetDailyCost: null });
  await service.patch("a", { action: "status", status: "RETIRED", retiredDate: "2026-02-01" });
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "a" } })).retiredDate?.toISOString().slice(0, 10), "2026-02-01");
  await service.patch("a", { action: "cover", coverImage: "/uploads/example.png" });
  await service.patch("a", { action: "trash" });
  await service.patch("a", { action: "trash" });
  await assert.rejects(service.patch("a", { action: "status", status: "ACTIVE" }));
  await assert.rejects(service.patch("a", { action: "cover", coverImage: null }));
  await service.patch("a", { action: "restore" });
  await service.patch("a", { action: "restore" });
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "a" } })).deletedAt, null);
  assert.equal(mapAssetWriteError(new Error("secret details")).body.error, "保存失败，请稍后重试");
});

test("状态快捷操作写入结束日期、拒绝倒挂日期并保留原结束日期", async () => {
  await db.asset.update({ where: { id: "a" }, data: { purchaseDate: new Date("2026-01-01") } });

  // 已结束状态缺少对应日期时明确拒绝，不把今天伪装成历史结束日。
  await assert.rejects(service.patch("a", { action: "status", status: "RETIRED" }), /退役日期/);
  await assert.rejects(service.patch("a", { action: "status", status: "RETIRED", retiredDate: "2025-12-31" }), /不能早于购买日期/);

  await service.patch("a", { action: "status", status: "SOLD", soldDate: "2026-01-10", soldPrice: 800 });
  const sold = await db.asset.findUniqueOrThrow({ where: { id: "a" } });
  assert.equal(sold.soldPrice, 800);
  assert.equal(sold.soldDate?.toISOString().slice(0, 10), "2026-01-10");

  // 重复同一状态且不传日期/价格时，原结束日期和卖出价都保持不变。
  await service.patch("a", { action: "status", status: "SOLD" });
  const repeated = await db.asset.findUniqueOrThrow({ where: { id: "a" } });
  assert.equal(repeated.soldDate?.toISOString().slice(0, 10), "2026-01-10");
  assert.equal(repeated.soldPrice, 800);

  // 显式 null 才表示清空卖出价。
  await service.patch("a", { action: "status", status: "SOLD", soldPrice: null });
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "a" } })).soldPrice, null);

  // 0 元卖出是合法值，不能被当作未填写。
  await service.patch("a", { action: "status", status: "SOLD", soldPrice: 0 });
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "a" } })).soldPrice, 0);

  // 整份新增/编辑同样执行状态日期和先后顺序校验。
  await assert.rejects(service.create({ name: "Sold without date", price: 10, status: "SOLD" }), /卖出日期/);
  await assert.rejects(service.update("b", {
    name: "Bad dates", price: 10, status: "SOLD", purchaseDate: "2026-01-01", soldDate: "2025-12-31"
  }), /不能早于购买日期/);
  const created = await service.create({ name: "Sold for zero", price: 100, status: "SOLD", purchaseDate: "2026-01-01", soldDate: "2026-01-10", soldPrice: 0 });
  assert.equal(created.soldPrice, 0);
  assert.equal(created.soldDate?.toISOString().slice(0, 10), "2026-01-10");
});

test("订阅详情只读取一次主实体，DTO 口径一致且不重复携带账单", async () => {
  const row = await db.asset.create({ data: {
    name: "Subscription", assetCode: "S", isSubscription: true, subStatus: "active", price: 30, billingCycle: "MONTHLY",
    subscriptionBills: { create: { billDate: new Date("2026-03-01"), amount: 30, status: "paid" } },
  }, include: { subscriptionBills: { orderBy: { billDate: "desc" } } } });
  let reads = 0;
  const counted = db.$extends({ query: { asset: { async findFirst({ args, query }) { reads++; return query(args); } } } });
  const result = await getAssetDetail(row.id, counted as unknown as PrismaClient);
  assert.equal(reads, 1);
  assert.deepEqual(result?.subscription, mapToDTO(row));
  assert.equal("subscriptionBills" in result!.asset, false);
  assert.equal(result!.subscription!.bills.length, 1);
  assert.equal(await getAssetDetail("deleted", db), null);
});

test("整份资产写入拒绝非法成本、日期和类型，失败不产生部分记录", async () => {
  for (const input of [null, [], { name: "Bad", price: -1 }, { name: "Bad", price: true },
    { name: "Bad", purchaseDate: "2026-02-30" }, { name: "Bad", isSubscription: true },
    { name: "Bad", addOns: [{ name: "Bad child", amount: -2 }] }, { name: "Bad", tagIds: ["missing"] }]) {
    await assert.rejects(service.create(input));
  }
  assert.equal(await db.asset.count(), 3);
  assert.equal(await db.addOn.count(), 0);
});

test("整份资产编辑禁止修改回收站、订阅及不存在资产，原标签不受影响", async () => {
  const tag = await db.tag.create({ data: { name: `Tag ${Date.now()}` } });
  await db.assetTag.create({ data: { assetId: "deleted", tagId: tag.id } });
  await db.asset.update({ where: { id: "b" }, data: { isSubscription: true } });
  for (const id of ["deleted", "b", "missing"]) await assert.rejects(service.update(id, { name: "Modified", price: 999 }));
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "deleted" } })).name, "Deleted");
  assert.equal(await db.assetTag.count({ where: { assetId: "deleted" } }), 1);
  await assert.rejects(service.update("a", { name: "Modified", price: 999, categoryId: "missing" }));
  assert.equal((await db.asset.findUniqueOrThrow({ where: { id: "a" } })).price, 100);
});

test("新增与整份编辑保持成本目标、零元售出和标签去重口径", async () => {
  const tag = await db.tag.create({ data: { name: `Dedup ${Date.now()}` } });
  const created = await service.create({ name: "Cost goal", price: "100", soldPrice: 0,
    targetType: "DAYS", targetValue: 10, targetUnit: "DAY", tagIds: [tag.id, tag.id],
    addOns: [{ name: "Counted", amount: 20, included: true }, { name: "Ignored", amount: 100, includeInCost: false }],
    maintenanceRecords: [{ type: "repair", cost: 30, includeInCost: true }],
  });
  assert.equal(Number(created.targetDailyCost), 15);
  assert.equal(created.soldPrice, 0);
  assert.equal(created.tags.length, 1);
  assert.ok(created.addOns.every(row => row.included === row.includeInCost));
  const updated = await service.update(created.id, { name: "Edited", price: 200, soldPrice: 0,
    targetType: "DAYS", targetValue: 10, targetUnit: "DAY", tagIds: [tag.id] });
  assert.equal(Number(updated.targetDailyCost), 25);
  assert.equal(updated.addOns.length, 2);
  assert.equal(updated.soldPrice, 0);
});
