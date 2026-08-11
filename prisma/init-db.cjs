const Database = require("better-sqlite3");
const path = require("node:path");
const { existsSync, mkdirSync } = require("node:fs");

const url = process.env.DATABASE_URL || "file:./data/seesum.db";
const file = path.resolve(process.cwd(), url.replace(/^file:/, ""));
const dir = path.dirname(file);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

const db = new Database(file);
db.pragma("foreign_keys = ON");

function columnExists(table, column) {
  try {
    const info = db.prepare(`PRAGMA table_info("${table}")`).all();
    return info.some(col => col.name === column);
  } catch (e) {
    return false;
  }
}

function addColumnIfNotExists(table, column, type) {
  if (!columnExists(table, column)) {
    try {
      db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${type};`);
    } catch (e) {
      console.error(`Failed to add column ${column} to table ${table}:`, e);
    }
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "slug" TEXT, "icon" TEXT, "color" TEXT NOT NULL DEFAULT '#1c3a13', "description" TEXT, "sortOrder" INTEGER NOT NULL DEFAULT 0, "isEnabled" BOOLEAN NOT NULL DEFAULT true, "isSystem" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "Tag" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "color" TEXT NOT NULL DEFAULT '#d3fa99', "group" TEXT, "description" TEXT, "sortOrder" INTEGER NOT NULL DEFAULT 0, "isSystem" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "Location" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "parentId" TEXT, "description" TEXT, "icon" TEXT, "color" TEXT NOT NULL DEFAULT '#6d8c89', "sortOrder" INTEGER NOT NULL DEFAULT 0, "isArchived" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "Location_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "Asset" ("id" TEXT NOT NULL PRIMARY KEY, "assetCode" TEXT NOT NULL, "name" TEXT NOT NULL, "description" TEXT, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "price" REAL NOT NULL DEFAULT 0, "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "serialNumber" TEXT, "warrantyExpireDate" DATETIME, "coverImage" TEXT, "notes" TEXT, "soldDate" DATETIME, "soldPrice" REAL, "retiredDate" DATETIME, "lostDate" DATETIME, "isSubscription" BOOLEAN NOT NULL DEFAULT false, "billingCycle" TEXT, "nextRenewalDate" DATETIME, "autoRenew" BOOLEAN NOT NULL DEFAULT false, "targetType" TEXT, "targetValue" REAL, "targetUnit" TEXT, "targetDailyCost" DECIMAL, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, "categoryId" TEXT, "locationId" TEXT, "subStatus" TEXT, "subscriptionSource" TEXT, "paymentMethod" TEXT, "serviceUrl" TEXT, "manageUrl" TEXT, "usageFrequency" TEXT, "valueRating" INTEGER, "worthKeeping" TEXT, CONSTRAINT "Asset_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE, CONSTRAINT "Asset_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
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
CREATE INDEX IF NOT EXISTS "Asset_purchaseDate_idx" ON "Asset"("purchaseDate");
CREATE INDEX IF NOT EXISTS "AssetTag_tagId_idx" ON "AssetTag"("tagId");
CREATE INDEX IF NOT EXISTS "MaintenanceRecord_assetId_date_idx" ON "MaintenanceRecord"("assetId", "date");
CREATE INDEX IF NOT EXISTS "MaintenanceRecord_date_idx" ON "MaintenanceRecord"("date");
CREATE INDEX IF NOT EXISTS "AddOn_assetId_createdAt_idx" ON "AddOn"("assetId", "createdAt");
CREATE INDEX IF NOT EXISTS "AddOn_purchaseDate_idx" ON "AddOn"("purchaseDate");
CREATE INDEX IF NOT EXISTS "Attachment_assetId_createdAt_idx" ON "Attachment"("assetId", "createdAt");
CREATE INDEX IF NOT EXISTS "Reminder_status_date_idx" ON "Reminder"("status", "date");
CREATE INDEX IF NOT EXISTS "Reminder_assetId_idx" ON "Reminder"("assetId");
CREATE TABLE IF NOT EXISTS "SubscriptionBill" ("id" TEXT NOT NULL PRIMARY KEY, "assetId" TEXT NOT NULL, "billDate" DATETIME NOT NULL, "amount" REAL NOT NULL DEFAULT 0, "currency" TEXT NOT NULL DEFAULT 'CNY', "periodStart" DATETIME, "periodEnd" DATETIME, "status" TEXT NOT NULL DEFAULT 'paid', "paymentMethod" TEXT, "note" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "SubscriptionBill_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE INDEX IF NOT EXISTS "SubscriptionBill_assetId_billDate_idx" ON "SubscriptionBill"("assetId", "billDate");
CREATE INDEX IF NOT EXISTS "SubscriptionBill_assetId_status_idx" ON "SubscriptionBill"("assetId", "status");
CREATE INDEX IF NOT EXISTS "SubscriptionBill_status_billDate_idx" ON "SubscriptionBill"("status", "billDate");
CREATE TABLE IF NOT EXISTS "Game" ("id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "originalTitle" TEXT, "sortTitle" TEXT, "description" TEXT, "coverImage" TEXT, "heroImage" TEXT, "externalCoverUrl" TEXT, "imageSyncedAt" DATETIME, "platform" TEXT NOT NULL, "store" TEXT, "mediaFormat" TEXT NOT NULL DEFAULT 'Digital', "status" TEXT NOT NULL DEFAULT 'BACKLOG', "price" REAL NOT NULL DEFAULT 0, "currency" TEXT NOT NULL DEFAULT 'CNY', "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "region" TEXT, "soldDate" DATETIME, "soldPrice" REAL, "soldChannel" TEXT, "developer" TEXT, "publisher" TEXT, "releaseDate" DATETIME, "genres" TEXT, "playtimeMinutes" INTEGER NOT NULL DEFAULT 0, "startedAt" DATETIME, "finishedAt" DATETIME, "lastPlayedAt" DATETIME, "rating" INTEGER, "worthKeeping" TEXT, "notes" TEXT, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "GameAddOn" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL, "name" TEXT NOT NULL, "type" TEXT, "amount" REAL NOT NULL DEFAULT 0, "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "includeInCost" BOOLEAN NOT NULL DEFAULT true, "description" TEXT, "attachment" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME, CONSTRAINT "GameAddOn_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "GameExternalLink" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL, "source" TEXT NOT NULL, "externalId" TEXT, "url" TEXT, "lastSyncedAt" DATETIME, "rawSnapshot" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "GameExternalLink_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "GameMetadataCache" ("id" TEXT NOT NULL PRIMARY KEY, "source" TEXT NOT NULL, "cacheKey" TEXT NOT NULL, "payload" TEXT NOT NULL, "expiresAt" DATETIME NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "IntegrationSetting" ("id" TEXT NOT NULL PRIMARY KEY, "provider" TEXT NOT NULL, "key" TEXT NOT NULL, "valueEncrypted" TEXT NOT NULL, "valuePreview" TEXT, "source" TEXT NOT NULL DEFAULT 'ui', "lastTestedAt" DATETIME, "lastStatus" TEXT, "lastErrorType" TEXT, "lastErrorMessage" TEXT, "expiresAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE INDEX IF NOT EXISTS "Game_deletedAt_idx" ON "Game"("deletedAt");
CREATE INDEX IF NOT EXISTS "Game_status_idx" ON "Game"("status");
CREATE INDEX IF NOT EXISTS "Game_platform_idx" ON "Game"("platform");
CREATE INDEX IF NOT EXISTS "Game_mediaFormat_idx" ON "Game"("mediaFormat");
CREATE INDEX IF NOT EXISTS "Game_updatedAt_idx" ON "Game"("updatedAt");
CREATE INDEX IF NOT EXISTS "Game_purchaseDate_idx" ON "Game"("purchaseDate");
CREATE INDEX IF NOT EXISTS "GameAddOn_gameId_createdAt_idx" ON "GameAddOn"("gameId", "createdAt");
CREATE INDEX IF NOT EXISTS "GameAddOn_purchaseDate_idx" ON "GameAddOn"("purchaseDate");
CREATE INDEX IF NOT EXISTS "GameExternalLink_gameId_source_idx" ON "GameExternalLink"("gameId", "source");
CREATE INDEX IF NOT EXISTS "GameExternalLink_source_externalId_idx" ON "GameExternalLink"("source", "externalId");
CREATE INDEX IF NOT EXISTS "GameMetadataCache_source_cacheKey_idx" ON "GameMetadataCache"("source", "cacheKey");
CREATE INDEX IF NOT EXISTS "GameMetadataCache_expiresAt_idx" ON "GameMetadataCache"("expiresAt");
CREATE UNIQUE INDEX IF NOT EXISTS "IntegrationSetting_provider_key_key" ON "IntegrationSetting"("provider", "key");
CREATE INDEX IF NOT EXISTS "IntegrationSetting_provider_idx" ON "IntegrationSetting"("provider");
`);

try { db.exec(`ALTER TABLE "Asset" ADD COLUMN "targetType" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Asset" ADD COLUMN "targetValue" REAL;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Asset" ADD COLUMN "targetUnit" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Asset" ADD COLUMN "targetDailyCost" DECIMAL;`); } catch(e) {}
try { db.exec(`ALTER TABLE "MaintenanceRecord" ADD COLUMN "includeInCost" BOOLEAN NOT NULL DEFAULT true;`); } catch(e) {}
try { db.exec(`ALTER TABLE "MaintenanceRecord" ADD COLUMN "provider" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "MaintenanceRecord" ADD COLUMN "updatedAt" DATETIME;`); } catch(e) {}
try { db.exec(`ALTER TABLE "AddOn" ADD COLUMN "type" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "AddOn" ADD COLUMN "purchaseChannel" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "AddOn" ADD COLUMN "orderNumber" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "AddOn" ADD COLUMN "includeInCost" BOOLEAN NOT NULL DEFAULT true;`); } catch(e) {}
try { db.exec(`ALTER TABLE "AddOn" ADD COLUMN "updatedAt" DATETIME;`); } catch(e) {}
try { db.exec(`UPDATE "AddOn" SET "includeInCost" = "included" WHERE "includeInCost" IS NULL;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Category" ADD COLUMN "slug" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Category" ADD COLUMN "description" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Category" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Category" ADD COLUMN "isEnabled" BOOLEAN NOT NULL DEFAULT true;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Category" ADD COLUMN "isSystem" BOOLEAN NOT NULL DEFAULT false;`); } catch(e) {}
try { db.exec(`UPDATE "Category" SET "sortOrder" = "sort" WHERE "sortOrder" = 0 AND EXISTS (SELECT 1 FROM pragma_table_info('Category') WHERE name = 'sort');`); } catch(e) {}
try { db.exec(`UPDATE "Category" SET "isEnabled" = "enabled" WHERE EXISTS (SELECT 1 FROM pragma_table_info('Category') WHERE name = 'enabled');`); } catch(e) {}
try { db.exec(`ALTER TABLE "Tag" ADD COLUMN "group" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Tag" ADD COLUMN "description" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Tag" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Tag" ADD COLUMN "isSystem" BOOLEAN NOT NULL DEFAULT false;`); } catch(e) {}
try { db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS "Category_slug_key" ON "Category"("slug");`); } catch(e) {}
try { db.exec(`CREATE INDEX IF NOT EXISTS "Category_isEnabled_sortOrder_idx" ON "Category"("isEnabled", "sortOrder");`); } catch(e) {}
try { db.exec(`CREATE INDEX IF NOT EXISTS "Tag_group_sortOrder_idx" ON "Tag"("group", "sortOrder");`); } catch(e) {}
try { db.exec(`ALTER TABLE "Location" ADD COLUMN "description" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Location" ADD COLUMN "icon" TEXT;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Location" ADD COLUMN "color" TEXT NOT NULL DEFAULT '#6d8c89';`); } catch(e) {}
try { db.exec(`ALTER TABLE "Location" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;`); } catch(e) {}
try { db.exec(`ALTER TABLE "Location" ADD COLUMN "isArchived" BOOLEAN NOT NULL DEFAULT false;`); } catch(e) {}
try { db.exec(`CREATE INDEX IF NOT EXISTS "Location_parentId_idx" ON "Location"("parentId");`); } catch(e) {}
try { db.exec(`CREATE INDEX IF NOT EXISTS "Location_isArchived_sortOrder_idx" ON "Location"("isArchived", "sortOrder");`); } catch(e) {}

const newAssetColumns = [
  { name: "subStatus", type: "TEXT" },
  { name: "subscriptionSource", type: "TEXT" },
  { name: "paymentMethod", type: "TEXT" },
  { name: "serviceUrl", type: "TEXT" },
  { name: "manageUrl", type: "TEXT" },
  { name: "usageFrequency", type: "TEXT" },
  { name: "valueRating", type: "INTEGER" },
  { name: "worthKeeping", type: "TEXT" }
];

for (const col of newAssetColumns) {
  addColumnIfNotExists("Asset", col.name, col.type);
}

// 游戏表新增字段：外部封面 URL 与图片缓存时间
addColumnIfNotExists("Game", "externalCoverUrl", "TEXT");
addColumnIfNotExists("Game", "imageSyncedAt", "DATETIME");

db.close();
