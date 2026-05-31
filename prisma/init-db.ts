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
CREATE TABLE IF NOT EXISTS "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT, "color" TEXT NOT NULL DEFAULT '#1c3a13', "sort" INTEGER NOT NULL DEFAULT 0, "enabled" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "Tag" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "color" TEXT NOT NULL DEFAULT '#d3fa99', "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "Location" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "parentId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "Location_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "Asset" ("id" TEXT NOT NULL PRIMARY KEY, "assetCode" TEXT NOT NULL, "name" TEXT NOT NULL, "description" TEXT, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "price" REAL NOT NULL DEFAULT 0, "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "serialNumber" TEXT, "warrantyExpireDate" DATETIME, "coverImage" TEXT, "notes" TEXT, "soldDate" DATETIME, "soldPrice" REAL, "retiredDate" DATETIME, "lostDate" DATETIME, "isSubscription" BOOLEAN NOT NULL DEFAULT false, "billingCycle" TEXT, "nextRenewalDate" DATETIME, "autoRenew" BOOLEAN NOT NULL DEFAULT false, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, "categoryId" TEXT, "locationId" TEXT, CONSTRAINT "Asset_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE, CONSTRAINT "Asset_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "AssetTag" ("assetId" TEXT NOT NULL, "tagId" TEXT NOT NULL, PRIMARY KEY ("assetId", "tagId"), CONSTRAINT "AssetTag_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "AssetTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "MaintenanceRecord" ("id" TEXT NOT NULL PRIMARY KEY, "assetId" TEXT NOT NULL, "date" DATETIME NOT NULL, "type" TEXT NOT NULL, "cost" REAL NOT NULL DEFAULT 0, "description" TEXT, "attachment" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "MaintenanceRecord_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "AddOn" ("id" TEXT NOT NULL PRIMARY KEY, "assetId" TEXT NOT NULL, "name" TEXT NOT NULL, "amount" REAL NOT NULL DEFAULT 0, "purchaseDate" DATETIME, "description" TEXT, "attachment" TEXT, "included" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "AddOn_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "Attachment" ("id" TEXT NOT NULL PRIMARY KEY, "fileName" TEXT NOT NULL, "filePath" TEXT NOT NULL, "fileType" TEXT NOT NULL, "fileSize" INTEGER NOT NULL, "assetId" TEXT NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Attachment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "Reminder" ("id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "type" TEXT NOT NULL, "date" DATETIME NOT NULL, "status" TEXT NOT NULL DEFAULT 'OPEN', "assetId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "Reminder_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE UNIQUE INDEX IF NOT EXISTS "Asset_assetCode_key" ON "Asset"("assetCode");
CREATE UNIQUE INDEX IF NOT EXISTS "Category_name_key" ON "Category"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "Tag_name_key" ON "Tag"("name");
`);

db.close();
