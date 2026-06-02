import Database from "better-sqlite3";
import path from "node:path";
import { existsSync, mkdirSync } from "node:fs";

function dbPath() {
  const url = process.env.DATABASE_URL ?? "file:./data/seesum.db";
  const raw = url.replace(/^file:/, "");
  return path.resolve(process.cwd(), raw);
}

const file = dbPath();
const dir = path.dirname(file);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

const db = new Database(file);
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "slug" TEXT, "icon" TEXT, "color" TEXT NOT NULL DEFAULT '#1c3a13', "description" TEXT, "sortOrder" INTEGER NOT NULL DEFAULT 0, "isEnabled" BOOLEAN NOT NULL DEFAULT true, "isSystem" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "Tag" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "color" TEXT NOT NULL DEFAULT '#d3fa99', "group" TEXT, "description" TEXT, "sortOrder" INTEGER NOT NULL DEFAULT 0, "isSystem" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "Location" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "parentId" TEXT, "description" TEXT, "icon" TEXT, "color" TEXT NOT NULL DEFAULT '#6d8c89', "sortOrder" INTEGER NOT NULL DEFAULT 0, "isArchived" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "Location_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "Asset" ("id" TEXT NOT NULL PRIMARY KEY, "assetCode" TEXT NOT NULL, "name" TEXT NOT NULL, "description" TEXT, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "price" REAL NOT NULL DEFAULT 0, "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "serialNumber" TEXT, "warrantyExpireDate" DATETIME, "coverImage" TEXT, "notes" TEXT, "soldDate" DATETIME, "soldPrice" REAL, "retiredDate" DATETIME, "lostDate" DATETIME, "isSubscription" BOOLEAN NOT NULL DEFAULT false, "billingCycle" TEXT, "nextRenewalDate" DATETIME, "autoRenew" BOOLEAN NOT NULL DEFAULT false, "targetDailyCost" DECIMAL, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, "categoryId" TEXT, "locationId" TEXT, CONSTRAINT "Asset_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE, CONSTRAINT "Asset_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "AssetTag" ("assetId" TEXT NOT NULL, "tagId" TEXT NOT NULL, PRIMARY KEY ("assetId", "tagId"), CONSTRAINT "AssetTag_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "AssetTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "MaintenanceRecord" ("id" TEXT NOT NULL PRIMARY KEY, "assetId" TEXT NOT NULL, "date" DATETIME NOT NULL, "type" TEXT NOT NULL, "cost" REAL NOT NULL DEFAULT 0, "includeInCost" BOOLEAN NOT NULL DEFAULT true, "provider" TEXT, "description" TEXT, "attachment" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME, CONSTRAINT "MaintenanceRecord_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "AddOn" ("id" TEXT NOT NULL PRIMARY KEY, "assetId" TEXT NOT NULL, "name" TEXT NOT NULL, "type" TEXT, "amount" REAL NOT NULL DEFAULT 0, "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "includeInCost" BOOLEAN NOT NULL DEFAULT true, "description" TEXT, "attachment" TEXT, "included" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME, CONSTRAINT "AddOn_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "Attachment" ("id" TEXT NOT NULL PRIMARY KEY, "fileName" TEXT NOT NULL, "filePath" TEXT NOT NULL, "fileType" TEXT NOT NULL, "fileSize" INTEGER NOT NULL, "assetId" TEXT NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Attachment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "Reminder" ("id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "type" TEXT NOT NULL, "date" DATETIME NOT NULL, "status" TEXT NOT NULL DEFAULT 'OPEN', "assetId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "Reminder_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE UNIQUE INDEX IF NOT EXISTS "Asset_assetCode_key" ON "Asset"("assetCode");
CREATE UNIQUE INDEX IF NOT EXISTS "Category_name_key" ON "Category"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "Tag_name_key" ON "Tag"("name");
CREATE INDEX IF NOT EXISTS "Asset_deletedAt_idx" ON "Asset"("deletedAt");
CREATE INDEX IF NOT EXISTS "Asset_isSubscription_deletedAt_idx" ON "Asset"("isSubscription", "deletedAt");
CREATE INDEX IF NOT EXISTS "Asset_status_idx" ON "Asset"("status");
CREATE INDEX IF NOT EXISTS "Asset_categoryId_idx" ON "Asset"("categoryId");
CREATE INDEX IF NOT EXISTS "Asset_updatedAt_idx" ON "Asset"("updatedAt");
CREATE INDEX IF NOT EXISTS "AssetTag_tagId_idx" ON "AssetTag"("tagId");
CREATE INDEX IF NOT EXISTS "MaintenanceRecord_assetId_date_idx" ON "MaintenanceRecord"("assetId", "date");
CREATE INDEX IF NOT EXISTS "AddOn_assetId_createdAt_idx" ON "AddOn"("assetId", "createdAt");
CREATE INDEX IF NOT EXISTS "Attachment_assetId_createdAt_idx" ON "Attachment"("assetId", "createdAt");
CREATE INDEX IF NOT EXISTS "Reminder_status_date_idx" ON "Reminder"("status", "date");
CREATE INDEX IF NOT EXISTS "Reminder_assetId_idx" ON "Reminder"("assetId");
`);

for (const sql of [
  `ALTER TABLE "Asset" ADD COLUMN "targetType" TEXT;`,
  `ALTER TABLE "Asset" ADD COLUMN "targetValue" REAL;`,
  `ALTER TABLE "Asset" ADD COLUMN "targetUnit" TEXT;`,
  `ALTER TABLE "Asset" ADD COLUMN "targetDailyCost" DECIMAL;`,
  `ALTER TABLE "MaintenanceRecord" ADD COLUMN "includeInCost" BOOLEAN NOT NULL DEFAULT true;`,
  `ALTER TABLE "MaintenanceRecord" ADD COLUMN "provider" TEXT;`,
  `ALTER TABLE "MaintenanceRecord" ADD COLUMN "updatedAt" DATETIME;`,
  `ALTER TABLE "AddOn" ADD COLUMN "type" TEXT;`,
  `ALTER TABLE "AddOn" ADD COLUMN "purchaseChannel" TEXT;`,
  `ALTER TABLE "AddOn" ADD COLUMN "orderNumber" TEXT;`,
  `ALTER TABLE "AddOn" ADD COLUMN "includeInCost" BOOLEAN NOT NULL DEFAULT true;`,
  `ALTER TABLE "AddOn" ADD COLUMN "updatedAt" DATETIME;`,
  `UPDATE "AddOn" SET "includeInCost" = "included" WHERE "includeInCost" IS NULL;`,
  `ALTER TABLE "Category" ADD COLUMN "slug" TEXT;`,
  `ALTER TABLE "Category" ADD COLUMN "description" TEXT;`,
  `ALTER TABLE "Category" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE "Category" ADD COLUMN "isEnabled" BOOLEAN NOT NULL DEFAULT true;`,
  `ALTER TABLE "Category" ADD COLUMN "isSystem" BOOLEAN NOT NULL DEFAULT false;`,
  `UPDATE "Category" SET "sortOrder" = "sort" WHERE "sortOrder" = 0 AND EXISTS (SELECT 1 FROM pragma_table_info('Category') WHERE name = 'sort');`,
  `UPDATE "Category" SET "isEnabled" = "enabled" WHERE EXISTS (SELECT 1 FROM pragma_table_info('Category') WHERE name = 'enabled');`,
  `ALTER TABLE "Tag" ADD COLUMN "group" TEXT;`,
  `ALTER TABLE "Tag" ADD COLUMN "description" TEXT;`,
  `ALTER TABLE "Tag" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE "Tag" ADD COLUMN "isSystem" BOOLEAN NOT NULL DEFAULT false;`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Category_slug_key" ON "Category"("slug");`,
  `CREATE INDEX IF NOT EXISTS "Category_isEnabled_sortOrder_idx" ON "Category"("isEnabled", "sortOrder");`,
  `CREATE INDEX IF NOT EXISTS "Tag_group_sortOrder_idx" ON "Tag"("group", "sortOrder");`,
  `ALTER TABLE "Location" ADD COLUMN "description" TEXT;`,
  `ALTER TABLE "Location" ADD COLUMN "icon" TEXT;`,
  `ALTER TABLE "Location" ADD COLUMN "color" TEXT NOT NULL DEFAULT '#6d8c89';`,
  `ALTER TABLE "Location" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE "Location" ADD COLUMN "isArchived" BOOLEAN NOT NULL DEFAULT false;`,
  `CREATE INDEX IF NOT EXISTS "Location_parentId_idx" ON "Location"("parentId");`,
  `CREATE INDEX IF NOT EXISTS "Location_isArchived_sortOrder_idx" ON "Location"("isArchived", "sortOrder");`
]) {
  try { db.exec(sql); } catch {}
}

db.close();
