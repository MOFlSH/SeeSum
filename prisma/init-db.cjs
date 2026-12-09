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
CREATE TABLE IF NOT EXISTS "Asset" ("id" TEXT NOT NULL PRIMARY KEY, "assetCode" TEXT NOT NULL, "name" TEXT NOT NULL, "description" TEXT, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "price" REAL NOT NULL DEFAULT 0, "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "serialNumber" TEXT, "warrantyExpireDate" DATETIME, "coverImage" TEXT, "notes" TEXT, "soldDate" DATETIME, "soldPrice" REAL, "retiredDate" DATETIME, "lostDate" DATETIME, "isSubscription" BOOLEAN NOT NULL DEFAULT false, "billingCycle" TEXT, "nextRenewalDate" DATETIME, "autoRenew" BOOLEAN NOT NULL DEFAULT false, "targetType" TEXT, "targetValue" REAL, "targetUnit" TEXT, "targetDailyCost" DECIMAL, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, "categoryId" TEXT, "locationId" TEXT, "subStatus" TEXT, "subscriptionSource" TEXT, "paymentMethod" TEXT, "serviceUrl" TEXT, "manageUrl" TEXT, "usageFrequency" TEXT, "valueRating" INTEGER, "worthKeeping" TEXT, "serviceExpiresAt" DATETIME, "serviceExpirySource" TEXT, "serviceExpiryBillId" TEXT, "serviceExpiryManualDate" DATETIME, "renewalDateSource" TEXT, "renewalPrice" REAL, "renewalMode" TEXT, CONSTRAINT "Asset_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE, CONSTRAINT "Asset_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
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
CREATE TABLE IF NOT EXISTS "Game" ("id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "originalTitle" TEXT, "sortTitle" TEXT, "description" TEXT, "coverImage" TEXT, "heroImage" TEXT, "externalCoverUrl" TEXT, "imageSyncedAt" DATETIME, "developer" TEXT, "publisher" TEXT, "releaseDate" DATETIME, "genres" TEXT, "playStatus" TEXT NOT NULL DEFAULT 'BACKLOG', "rating" REAL, "notes" TEXT, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "GameOwnership" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL, "editionName" TEXT, "platform" TEXT NOT NULL, "region" TEXT, "mediaFormat" TEXT NOT NULL, "acquisitionType" TEXT NOT NULL, "ownershipStatus" TEXT NOT NULL DEFAULT 'ACTIVE', "store" TEXT, "purchaseChannel" TEXT, "orderNumber" TEXT, "originalPrice" REAL, "originalCurrency" TEXT, "paidAmountCny" REAL, "purchaseDate" DATETIME, "soldOriginalPrice" REAL, "soldOriginalCurrency" TEXT, "soldAmountCny" REAL, "soldDate" DATETIME, "soldChannel" TEXT, "wishTargetPriceSnapshot" REAL, "wishTargetCurrencySnapshot" TEXT, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "GameOwnership_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "GameWish" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL, "desiredPlatform" TEXT, "priority" TEXT NOT NULL, "targetPrice" REAL, "targetCurrency" TEXT, "notes" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "GameWish_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "GameAddOn" ("id" TEXT NOT NULL PRIMARY KEY, "ownershipId" TEXT NOT NULL, "name" TEXT NOT NULL, "type" TEXT, "acquisitionType" TEXT, "parentAddOnId" TEXT, "accessStatus" TEXT, "accessExpiresAt" DATETIME, "originalAmount" REAL, "originalCurrency" TEXT, "paidAmountCny" REAL NOT NULL, "purchaseDate" DATETIME, "purchaseChannel" TEXT, "orderNumber" TEXT, "includeInCost" BOOLEAN NOT NULL DEFAULT true, "description" TEXT, "attachment" TEXT, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "GameAddOn_ownershipId_fkey" FOREIGN KEY ("ownershipId") REFERENCES "GameOwnership" ("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "GameAddOn_parentAddOnId_fkey" FOREIGN KEY ("parentAddOnId") REFERENCES "GameAddOn" ("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "GameAddOnRefund" ("id" TEXT NOT NULL PRIMARY KEY, "addOnId" TEXT NOT NULL, "amountCny" REAL NOT NULL, "refundedAt" DATETIME NOT NULL, "endsAccess" BOOLEAN NOT NULL DEFAULT false, "note" TEXT, "deletedAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "GameAddOnRefund_addOnId_fkey" FOREIGN KEY ("addOnId") REFERENCES "GameAddOn" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "GameExternalLink" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL, "source" TEXT NOT NULL, "externalId" TEXT, "url" TEXT, "lastSyncedAt" DATETIME, "rawSnapshot" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, CONSTRAINT "GameExternalLink_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE IF NOT EXISTS "GameMetadataCache" ("id" TEXT NOT NULL PRIMARY KEY, "source" TEXT NOT NULL, "cacheKey" TEXT NOT NULL, "payload" TEXT NOT NULL, "expiresAt" DATETIME NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS "IntegrationSetting" ("id" TEXT NOT NULL PRIMARY KEY, "provider" TEXT NOT NULL, "key" TEXT NOT NULL, "valueEncrypted" TEXT NOT NULL, "valuePreview" TEXT, "source" TEXT NOT NULL DEFAULT 'ui', "lastTestedAt" DATETIME, "lastStatus" TEXT, "lastErrorType" TEXT, "lastErrorMessage" TEXT, "expiresAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE INDEX IF NOT EXISTS "Game_deletedAt_idx" ON "Game"("deletedAt");
CREATE INDEX IF NOT EXISTS "Game_playStatus_idx" ON "Game"("playStatus");
CREATE INDEX IF NOT EXISTS "Game_updatedAt_idx" ON "Game"("updatedAt");
CREATE INDEX IF NOT EXISTS "Game_releaseDate_idx" ON "Game"("releaseDate");
CREATE UNIQUE INDEX IF NOT EXISTS "GameWish_gameId_key" ON "GameWish"("gameId");
CREATE INDEX IF NOT EXISTS "GameWish_priority_idx" ON "GameWish"("priority");
CREATE INDEX IF NOT EXISTS "GameWish_desiredPlatform_idx" ON "GameWish"("desiredPlatform");
CREATE INDEX IF NOT EXISTS "GameOwnership_gameId_ownershipStatus_idx" ON "GameOwnership"("gameId", "ownershipStatus");
CREATE INDEX IF NOT EXISTS "GameOwnership_platform_idx" ON "GameOwnership"("platform");
CREATE INDEX IF NOT EXISTS "GameOwnership_mediaFormat_idx" ON "GameOwnership"("mediaFormat");
CREATE INDEX IF NOT EXISTS "GameOwnership_acquisitionType_idx" ON "GameOwnership"("acquisitionType");
CREATE INDEX IF NOT EXISTS "GameOwnership_purchaseDate_idx" ON "GameOwnership"("purchaseDate");
CREATE INDEX IF NOT EXISTS "GameOwnership_soldDate_idx" ON "GameOwnership"("soldDate");
CREATE INDEX IF NOT EXISTS "GameOwnership_deletedAt_idx" ON "GameOwnership"("deletedAt");
CREATE INDEX IF NOT EXISTS "GameAddOn_ownershipId_createdAt_idx" ON "GameAddOn"("ownershipId", "createdAt");
CREATE INDEX IF NOT EXISTS "GameAddOn_purchaseDate_idx" ON "GameAddOn"("purchaseDate");
CREATE INDEX IF NOT EXISTS "GameAddOn_deletedAt_idx" ON "GameAddOn"("deletedAt");
CREATE INDEX IF NOT EXISTS "GameAddOnRefund_addOnId_refundedAt_idx" ON "GameAddOnRefund"("addOnId", "refundedAt");
CREATE INDEX IF NOT EXISTS "GameAddOnRefund_refundedAt_idx" ON "GameAddOnRefund"("refundedAt");
CREATE INDEX IF NOT EXISTS "GameAddOnRefund_deletedAt_idx" ON "GameAddOnRefund"("deletedAt");
CREATE INDEX IF NOT EXISTS "GameExternalLink_gameId_source_idx" ON "GameExternalLink"("gameId", "source");
CREATE INDEX IF NOT EXISTS "GameExternalLink_source_externalId_idx" ON "GameExternalLink"("source", "externalId");
CREATE INDEX IF NOT EXISTS "GameMetadataCache_source_cacheKey_idx" ON "GameMetadataCache"("source", "cacheKey");
CREATE INDEX IF NOT EXISTS "GameMetadataCache_expiresAt_idx" ON "GameMetadataCache"("expiresAt");
CREATE UNIQUE INDEX IF NOT EXISTS "IntegrationSetting_provider_key_key" ON "IntegrationSetting"("provider", "key");
CREATE INDEX IF NOT EXISTS "IntegrationSetting_provider_idx" ON "IntegrationSetting"("provider");
`);

addColumnIfNotExists("GameAddOn", "acquisitionType", "TEXT");
addColumnIfNotExists("GameAddOn", "parentAddOnId", 'TEXT REFERENCES "GameAddOn"("id") ON DELETE SET NULL ON UPDATE CASCADE');
addColumnIfNotExists("GameAddOn", "accessStatus", "TEXT");
addColumnIfNotExists("GameAddOn", "accessExpiresAt", "DATETIME");
db.exec(`CREATE INDEX IF NOT EXISTS "GameAddOn_parentAddOnId_idx" ON "GameAddOn"("parentAddOnId"); CREATE INDEX IF NOT EXISTS "GameAddOn_accessExpiresAt_idx" ON "GameAddOn"("accessExpiresAt");`);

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
  { name: "worthKeeping", type: "TEXT" },
  { name: "serviceExpiresAt", type: "DATETIME" },
  { name: "serviceExpirySource", type: "TEXT" },
  { name: "serviceExpiryBillId", type: "TEXT" },
  { name: "serviceExpiryManualDate", type: "DATETIME" },
  { name: "renewalDateSource", type: "TEXT" },
  { name: "renewalPrice", type: "REAL" },
  { name: "renewalMode", type: "TEXT" }
];

for (const col of newAssetColumns) {
  addColumnIfNotExists("Asset", col.name, col.type);
}

// 一次性迁移旧续费日期：保留原值，标记能被账单明确解释的来源；不推断续费报价。
db.exec(`
  UPDATE "Asset" SET
    "serviceExpiresAt" = "nextRenewalDate",
    "serviceExpirySource" = CASE WHEN EXISTS (
      SELECT 1 FROM "SubscriptionBill" b WHERE b."assetId" = "Asset"."id"
        AND b."status" = 'paid' AND b."periodEnd" = "Asset"."nextRenewalDate"
    ) THEN 'bill' ELSE 'manual' END,
    "serviceExpiryBillId" = (SELECT b."id" FROM "SubscriptionBill" b
      WHERE b."assetId" = "Asset"."id" AND b."status" = 'paid'
        AND b."periodEnd" = "Asset"."nextRenewalDate" ORDER BY b."billDate" DESC LIMIT 1)
  WHERE "isSubscription" = 1 AND "serviceExpirySource" IS NULL AND "nextRenewalDate" IS NOT NULL;
  UPDATE "Asset" SET "serviceExpiryManualDate" = "serviceExpiresAt"
    WHERE "isSubscription" = 1 AND "serviceExpirySource" = 'manual' AND "serviceExpiryManualDate" IS NULL;
  UPDATE "Asset" SET "renewalDateSource" = "serviceExpirySource"
    WHERE "isSubscription" = 1 AND "renewalDateSource" IS NULL AND "nextRenewalDate" IS NOT NULL;
  UPDATE "Asset" SET "renewalMode" = CASE
    WHEN "subStatus" = 'cancelled' THEN 'stop' WHEN "autoRenew" = 1 THEN 'auto' ELSE 'manual' END
    WHERE "isSubscription" = 1 AND "renewalMode" IS NULL;
`);

db.close();
