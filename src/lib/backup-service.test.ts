import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { createBusinessBackup, restoreBusinessBackupForTest } from "./backup-service";

function createTestDatabase(prefix: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dbFile = path.join(root, "backup-test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` }, stdio: "pipe"
  });
  return { root, dbFile, prisma: new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) }) };
}

test("versioned business backup round-trips all business tables without secrets or caches", async () => {
  const source = createTestDatabase("seesum-backup-source-");
  const target = createTestDatabase("seesum-backup-target-");
  try {
    await source.prisma.category.create({ data: { id: "cat-1", name: "数码", color: "#000" } });
    await source.prisma.tag.create({ data: { id: "tag-1", name: "重要", color: "#fff" } });
    await source.prisma.location.create({ data: { id: "loc-1", name: "书房" } });
    await source.prisma.asset.create({ data: { id: "asset-1", assetCode: "A-1", name: "订阅", isSubscription: true, price: 120, categoryId: "cat-1", locationId: "loc-1", deletedAt: new Date("2026-01-01T00:00:00Z") } });
    await source.prisma.assetTag.create({ data: { assetId: "asset-1", tagId: "tag-1" } });
    await source.prisma.maintenanceRecord.create({ data: { id: "maint-1", assetId: "asset-1", date: new Date("2025-01-01T00:00:00Z"), type: "repair", cost: 20 } });
    await source.prisma.addOn.create({ data: { id: "addon-1", assetId: "asset-1", name: "配件", amount: 30 } });
    await source.prisma.attachment.create({ data: { id: "attachment-1", assetId: "asset-1", fileName: "a.pdf", filePath: "/uploads/a.pdf", fileType: "application/pdf", fileSize: 10 } });
    await source.prisma.reminder.createMany({ data: [
      { id: "reminder-asset", assetId: "asset-1", title: "续费", type: "SUBSCRIPTION_RENEWAL", date: new Date("2026-02-01T00:00:00Z") },
      { id: "reminder-free", title: "独立提醒", type: "CUSTOM", date: new Date("2026-03-01T00:00:00Z") }
    ] });
    await source.prisma.subscriptionBill.create({ data: { id: "bill-1", assetId: "asset-1", billDate: new Date("2025-01-01T00:00:00Z"), amount: 120 } });
    await source.prisma.game.create({ data: { id: "game-1", title: "游戏", deletedAt: new Date("2026-01-02T00:00:00Z") } });
    await source.prisma.gameOwnership.createMany({ data: [
      { id: "own-1", gameId: "game-1", platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 50 },
      { id: "own-2", gameId: "game-1", platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", paidAmountCny: 300, deletedAt: new Date("2026-01-03T00:00:00Z") }
    ] });
    await source.prisma.gameWish.create({ data: { id: "wish-1", gameId: "game-1", priority: "HIGH", targetPrice: 99, targetCurrency: "CNY" } });
    await source.prisma.gameAddOn.create({ data: { id: "game-addon-1", ownershipId: "own-1", name: "DLC", paidAmountCny: 20 } });
    await source.prisma.gameAddOn.create({ data: { id: "zz-season-pass", ownershipId: "own-1", name: "季票", type: "SeasonPass", paidAmountCny: 0, accessExpiresAt: new Date("2027-02-01T00:00:00Z") } });
    await source.prisma.gameAddOn.create({ data: { id: "00-child", ownershipId: "own-1", name: "季票内容", paidAmountCny: 0, acquisitionType: "PASS_INCLUDED", parentAddOnId: "zz-season-pass" } });
    await source.prisma.gameAddOnRefund.create({ data: { id: "refund-1", addOnId: "game-addon-1", amountCny: 5, refundedAt: new Date("2026-01-01T00:00:00Z"), endsAccess: true } });
    await source.prisma.gameExternalLink.create({ data: { id: "link-1", gameId: "game-1", source: "steam", externalId: "123" } });
    await source.prisma.gameMetadataCache.create({ data: { source: "steam", cacheKey: "x", payload: "secret-cache", expiresAt: new Date("2027-01-01T00:00:00Z") } });
    await source.prisma.integrationSetting.create({ data: { provider: "steam", key: "api", valueEncrypted: "top-secret" } });

    const backup = JSON.parse(JSON.stringify(await createBusinessBackup(source.prisma)));
    assert.equal(backup.formatVersion, 2);
    assert.equal(backup.reminders.length, 2);
    assert.equal(backup.subscriptionBills.length, 1);
    assert.equal(backup.gameOwnerships.length, 2);
    assert.equal(backup.gameAddOnRefunds.length, 1);
    assert.ok(!JSON.stringify(backup).includes("top-secret"));
    assert.ok(!JSON.stringify(backup).includes("secret-cache"));

    await restoreBusinessBackupForTest(target.prisma, backup, target.dbFile);
    assert.equal(await target.prisma.asset.count(), 1);
    assert.equal(await target.prisma.reminder.count(), 2);
    assert.equal((await target.prisma.subscriptionBill.aggregate({ _sum: { amount: true } }))._sum.amount, 120);
    assert.equal((await target.prisma.gameOwnership.aggregate({ _sum: { paidAmountCny: true } }))._sum.paidAmountCny, 350);
    assert.equal((await target.prisma.gameAddOn.aggregate({ _sum: { paidAmountCny: true } }))._sum.paidAmountCny, 20);
    assert.equal((await target.prisma.gameAddOnRefund.findUniqueOrThrow({ where: { id: "refund-1" } })).amountCny, 5);
    assert.equal((await target.prisma.gameAddOn.findUniqueOrThrow({ where: { id: "00-child" } })).parentAddOnId, "zz-season-pass");
    assert.equal((await target.prisma.gameAddOn.findUniqueOrThrow({ where: { id: "zz-season-pass" } })).accessExpiresAt?.toISOString(), "2027-02-01T00:00:00.000Z");
    assert.equal((await target.prisma.asset.findUniqueOrThrow({ where: { id: "asset-1" } })).deletedAt?.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal((await target.prisma.gameOwnership.findUniqueOrThrow({ where: { id: "own-2" } })).deletedAt?.toISOString(), "2026-01-03T00:00:00.000Z");
  } finally {
    await source.prisma.$disconnect();
    await target.prisma.$disconnect();
    fs.rmSync(source.root, { recursive: true, force: true });
    fs.rmSync(target.root, { recursive: true, force: true });
  }
});

test("test restore refuses a database outside the OS temporary directory", async () => {
  const source = createTestDatabase("seesum-backup-guard-");
  try {
    const backup = await createBusinessBackup(source.prisma);
    await assert.rejects(
      () => restoreBusinessBackupForTest(source.prisma, backup, path.resolve(process.cwd(), "data", "seesum.db")),
      /临时数据库/
    );
  } finally {
    await source.prisma.$disconnect();
    fs.rmSync(source.root, { recursive: true, force: true });
  }
});
