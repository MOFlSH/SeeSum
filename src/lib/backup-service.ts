import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

export const BUSINESS_BACKUP_FORMAT_VERSION = 2;

export type BusinessBackup = {
  formatVersion: number;
  exportedAt: string;
  assets: unknown[];
  categories: unknown[];
  tags: unknown[];
  assetTags: unknown[];
  locations: unknown[];
  maintenanceRecords: unknown[];
  addOns: unknown[];
  attachments: unknown[];
  reminders: unknown[];
  subscriptionBills: unknown[];
  games: unknown[];
  gameOwnerships: unknown[];
  gameWishes: unknown[];
  gameAddOns: unknown[];
  gameAddOnRefunds?: unknown[];
  gameExternalLinks: unknown[];
};

export async function createBusinessBackup(db: PrismaClient): Promise<BusinessBackup> {
  return db.$transaction(async (tx) => {
    const [
      assets, categories, tags, assetTags, locations, maintenanceRecords, addOns, attachments,
      reminders, subscriptionBills, games, gameOwnerships, gameWishes, gameAddOns, gameExternalLinks, gameAddOnRefunds
    ] = await Promise.all([
      tx.asset.findMany(),
      tx.category.findMany(),
      tx.tag.findMany(),
      tx.assetTag.findMany(),
      tx.location.findMany(),
      tx.maintenanceRecord.findMany(),
      tx.addOn.findMany(),
      tx.attachment.findMany(),
      tx.reminder.findMany(),
      tx.subscriptionBill.findMany(),
      tx.game.findMany(),
      tx.gameOwnership.findMany(),
      tx.gameWish.findMany(),
      tx.gameAddOn.findMany(),
      tx.gameExternalLink.findMany(),
      tx.gameAddOnRefund.findMany()
    ]);
    return {
      formatVersion: BUSINESS_BACKUP_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      assets,
      categories,
      tags,
      assetTags,
      locations,
      maintenanceRecords,
      addOns,
      attachments,
      reminders,
      subscriptionBills,
      games,
      gameOwnerships,
      gameWishes,
      gameAddOns,
      gameAddOnRefunds,
      gameExternalLinks
    };
  });
}

const DATE_FIELDS = new Set([
  "serviceExpiresAt", "serviceExpiryManualDate",
  "purchaseDate", "warrantyExpireDate", "soldDate", "retiredDate", "lostDate", "nextRenewalDate",
  "deletedAt", "createdAt", "updatedAt", "date", "billDate", "periodStart", "periodEnd", "releaseDate",
  "imageSyncedAt", "lastSyncedAt", "accessExpiresAt", "refundedAt"
]);

function reviveRows(rows: unknown[]): Record<string, unknown>[] {
  return rows.map((row) => Object.fromEntries(Object.entries(row as Record<string, unknown>).map(([key, value]) => [
    key,
    DATE_FIELDS.has(key) && typeof value === "string" ? new Date(value) : value
  ])));
}

function assertTemporaryDatabase(databasePath: string) {
  const relative = path.relative(path.resolve(os.tmpdir()), path.resolve(databasePath));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("测试恢复器只允许写入操作系统临时目录中的临时数据库");
  }
}

/** 测试专用恢复器；没有路由调用它，且强制限制在操作系统临时目录。 */
export async function restoreBusinessBackupForTest(db: PrismaClient, backup: BusinessBackup, databasePath: string) {
  assertTemporaryDatabase(databasePath);
  if (backup.formatVersion !== BUSINESS_BACKUP_FORMAT_VERSION) throw new Error("不支持的备份格式版本");

  await db.$transaction(async (tx) => {
    await tx.gameAddOnRefund.deleteMany();
    await tx.gameAddOn.deleteMany();
    await tx.gameOwnership.deleteMany();
    await tx.gameWish.deleteMany();
    await tx.gameExternalLink.deleteMany();
    await tx.game.deleteMany();
    await tx.subscriptionBill.deleteMany();
    await tx.assetTag.deleteMany();
    await tx.maintenanceRecord.deleteMany();
    await tx.addOn.deleteMany();
    await tx.attachment.deleteMany();
    await tx.reminder.deleteMany();
    await tx.asset.deleteMany();
    await tx.category.deleteMany();
    await tx.tag.deleteMany();
    await tx.location.deleteMany();

    if (backup.categories.length) await tx.category.createMany({ data: reviveRows(backup.categories) as never });
    if (backup.tags.length) await tx.tag.createMany({ data: reviveRows(backup.tags) as never });
    if (backup.locations.length) await tx.location.createMany({ data: reviveRows(backup.locations) as never });
    if (backup.assets.length) await tx.asset.createMany({ data: reviveRows(backup.assets) as never });
    if (backup.assetTags.length) await tx.assetTag.createMany({ data: reviveRows(backup.assetTags) as never });
    if (backup.maintenanceRecords.length) await tx.maintenanceRecord.createMany({ data: reviveRows(backup.maintenanceRecords) as never });
    if (backup.addOns.length) await tx.addOn.createMany({ data: reviveRows(backup.addOns) as never });
    if (backup.attachments.length) await tx.attachment.createMany({ data: reviveRows(backup.attachments) as never });
    if (backup.reminders.length) await tx.reminder.createMany({ data: reviveRows(backup.reminders) as never });
    if (backup.subscriptionBills.length) await tx.subscriptionBill.createMany({ data: reviveRows(backup.subscriptionBills) as never });
    if (backup.games.length) await tx.game.createMany({ data: reviveRows(backup.games) as never });
    if (backup.gameOwnerships.length) await tx.gameOwnership.createMany({ data: reviveRows(backup.gameOwnerships) as never });
    if (backup.gameWishes.length) await tx.gameWish.createMany({ data: reviveRows(backup.gameWishes) as never });
    if (backup.gameAddOns.length) {
      const rows = reviveRows(backup.gameAddOns);
      await tx.gameAddOn.createMany({ data: rows.map((row) => ({ ...row, parentAddOnId: null })) as never });
      for (const row of rows) if (typeof row.parentAddOnId === "string") {
        await tx.gameAddOn.update({ where: { id: String(row.id) }, data: { parentAddOnId: row.parentAddOnId } });
      }
    }
    if (backup.gameAddOnRefunds?.length) await tx.gameAddOnRefund.createMany({ data: reviveRows(backup.gameAddOnRefunds) as never });
    if (backup.gameExternalLinks.length) await tx.gameExternalLink.createMany({ data: reviveRows(backup.gameExternalLinks) as never });
  });
}
