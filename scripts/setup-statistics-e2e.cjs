/**
 * 统计 E2E 隔离数据库初始化脚本
 *
 * 只允许创建/重建 data/seesum-e2e.db，并写入统计 fixture 数据。
 * 删除前强制校验 basename，禁止读取或删除 data/seesum.db。
 */
const Database = require("better-sqlite3");
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const target = path.resolve(process.cwd(), "data", "seesum-e2e.db");
const basename = path.basename(target);

if (basename !== "seesum-e2e.db") {
  throw new Error(`拒绝操作非 E2E 数据库: ${basename}`);
}
if (basename === "seesum.db") {
  throw new Error("禁止操作或删除用户数据库 seesum.db");
}

// 1. 删除旧 E2E 库（校验通过后）；若文件被占用（如服务器正在运行）则改为清空数据表
if (fs.existsSync(target)) {
  try {
    fs.unlinkSync(target);
  } catch (e) {
    console.log("[setup-statistics-e2e] 数据库被占用，改为清空表数据重建");
    const db = new Database(target);
    for (const table of ["GameAddOn", "GameOwnership", "GameWish", "GameExternalLink", "Game", "SubscriptionBill", "AddOn", "MaintenanceRecord", "Asset", "Location", "Category"]) {
      db.prepare(`DELETE FROM "${table}"`).run();
    }
    db.close();
  }
}

// 2. 用项目初始化脚本建表
process.env.DATABASE_URL = `file:./data/seesum-e2e.db`;
execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
  cwd: process.cwd(),
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: `file:./data/seesum-e2e.db` },
});

// 3. 插入固定 fixture（统计测试方案第 5 节）
const db = new Database(target);
db.pragma("foreign_keys = ON");

const iso = (day) => `${day}T00:00:00.000Z`;

function insert(table, row) {
  const keys = Object.keys(row);
  const placeholders = keys.map(() => "?").join(", ");
  const values = keys.map((k) => {
    let v = row[k] === undefined ? null : row[k];
    if (typeof v === "boolean") v = v ? 1 : 0;
    if (v !== null && typeof v !== "number" && typeof v !== "string" && typeof v !== "bigint" && !Buffer.isBuffer(v)) {
      throw new Error(`不可绑定值 table=${table} key=${k} type=${typeof v} value=${String(v)}`);
    }
    return v;
  });
  db.prepare(`INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(", ")}) VALUES (${placeholders})`).run(...values);
}

// 分类 / 位置
for (const [id, name] of [
  ["cat-electronics", "电子产品"],
  ["cat-camera", "相机"],
  ["cat-console", "游戏主机"],
  ["cat-audio", "音频设备"],
  ["cat-other", "其他"],
]) {
  insert("Category", { id, name, color: "#1c3a13", sortOrder: 0, isEnabled: true, isSystem: false, createdAt: iso("2026-01-01"), updatedAt: iso("2026-01-01") });
}
for (const [id, name] of [["loc-home", "家"], ["loc-study", "书房"]]) {
  insert("Location", { id, name, color: "#6d8c89", sortOrder: 0, isArchived: false, createdAt: iso("2026-01-01"), updatedAt: iso("2026-01-01") });
}

// 实物资产：A 笔记本 / B 相机 / C 主机 / D 耳机 / E 无日期资产
const assetBase = { deletedAt: null, description: null, purchaseChannel: null, orderNumber: null, serialNumber: null, warrantyExpireDate: null, coverImage: null, notes: null, autoRenew: false, targetType: null, targetValue: null, targetUnit: null, targetDailyCost: null, subStatus: null, subscriptionSource: null, paymentMethod: null, serviceUrl: null, manageUrl: null, usageFrequency: null, valueRating: null, worthKeeping: null, createdAt: iso("2026-01-01"), updatedAt: iso("2026-01-01") };

const physicalAssets = [
  { id: "asset-a", assetCode: "asset-a", name: "A 笔记本", status: "ACTIVE", price: 1000, purchaseDate: iso("2026-01-01"), soldDate: null, soldPrice: null, retiredDate: null, lostDate: null, isSubscription: false, billingCycle: null, nextRenewalDate: null, categoryId: "cat-electronics", locationId: "loc-home" },
  { id: "asset-b", assetCode: "asset-b", name: "B 相机", status: "RETIRED", price: 600, purchaseDate: iso("2026-01-05"), soldDate: null, soldPrice: null, retiredDate: iso("2026-03-01"), lostDate: null, isSubscription: false, billingCycle: null, nextRenewalDate: null, categoryId: "cat-camera", locationId: "loc-home" },
  { id: "asset-c", assetCode: "asset-c", name: "C 主机", status: "SOLD", price: 1000, purchaseDate: iso("2026-01-01"), soldDate: iso("2026-03-15"), soldPrice: 700, retiredDate: null, lostDate: null, isSubscription: false, billingCycle: null, nextRenewalDate: null, categoryId: "cat-console", locationId: "loc-study" },
  { id: "asset-d", assetCode: "asset-d", name: "D 耳机", status: "LOST", price: 400, purchaseDate: iso("2026-02-01"), soldDate: null, soldPrice: null, retiredDate: null, lostDate: iso("2026-03-20"), isSubscription: false, billingCycle: null, nextRenewalDate: null, categoryId: "cat-audio", locationId: null },
  { id: "asset-e", assetCode: "asset-e", name: "E 无日期资产", status: "ACTIVE", price: 300, purchaseDate: null, soldDate: null, soldPrice: null, retiredDate: null, lostDate: null, isSubscription: false, billingCycle: null, nextRenewalDate: null, categoryId: "cat-other", locationId: null },
];
for (const asset of physicalAssets) insert("Asset", { ...assetBase, ...asset });

// 订阅：S1 云服务 / S2 年度工具 / S3 已取消 / S4 买断 / S5 无账单
const subscriptions = [
  { id: "sub-s1", assetCode: "sub-s1", name: "S1 云服务", status: "ACTIVE", price: 30, purchaseDate: iso("2026-01-01"), soldDate: null, soldPrice: null, retiredDate: null, lostDate: null, isSubscription: true, billingCycle: "MONTHLY", nextRenewalDate: iso("2026-04-05"), subStatus: "active", subscriptionSource: "official", paymentMethod: "wechat", usageFrequency: "daily", autoRenew: true, categoryId: null, locationId: null },
  { id: "sub-s2", assetCode: "sub-s2", name: "S2 年度工具", status: "ACTIVE", price: 120, purchaseDate: iso("2026-03-10"), soldDate: null, soldPrice: null, retiredDate: null, lostDate: null, isSubscription: true, billingCycle: "YEARLY", nextRenewalDate: iso("2027-03-10"), subStatus: "active", subscriptionSource: "official", paymentMethod: "alipay", usageFrequency: "weekly", autoRenew: true, categoryId: null, locationId: null },
  { id: "sub-s3", assetCode: "sub-s3", name: "S3 已取消服务", status: "ACTIVE", price: 20, purchaseDate: iso("2026-01-10"), soldDate: null, soldPrice: null, retiredDate: null, lostDate: null, isSubscription: true, billingCycle: "MONTHLY", nextRenewalDate: null, subStatus: "cancelled", subscriptionSource: "app_store", paymentMethod: null, usageFrequency: "rarely", autoRenew: false, categoryId: null, locationId: null },
  { id: "sub-s4", assetCode: "sub-s4", name: "S4 买断软件", status: "ACTIVE", price: 300, purchaseDate: iso("2026-01-15"), soldDate: null, soldPrice: null, retiredDate: null, lostDate: null, isSubscription: true, billingCycle: "ONE_TIME", nextRenewalDate: null, subStatus: "active", subscriptionSource: "official", paymentMethod: null, usageFrequency: null, autoRenew: false, categoryId: null, locationId: null },
  { id: "sub-s5", assetCode: "sub-s5", name: "S5 无账单订阅", status: "ACTIVE", price: 10, purchaseDate: iso("2026-02-01"), soldDate: null, soldPrice: null, retiredDate: null, lostDate: null, isSubscription: true, billingCycle: "MONTHLY", nextRenewalDate: iso("2026-03-01"), subStatus: "active", subscriptionSource: "other", paymentMethod: null, usageFrequency: null, autoRenew: true, categoryId: null, locationId: null },
];
for (const sub of subscriptions) insert("Asset", { ...assetBase, ...sub });

// 附加项 / 维护
insert("AddOn", { id: "addon-a1", assetId: "asset-a", name: "A 内存升级", type: null, amount: 100, purchaseDate: iso("2026-01-10"), purchaseChannel: null, orderNumber: null, includeInCost: true, description: null, attachment: null, included: true, createdAt: iso("2026-01-10"), updatedAt: iso("2026-01-10") });
insert("AddOn", { id: "addon-a2", assetId: "asset-a", name: "A 装饰贴纸", type: null, amount: 50, purchaseDate: iso("2026-01-12"), purchaseChannel: null, orderNumber: null, includeInCost: false, description: null, attachment: null, included: false, createdAt: iso("2026-01-12"), updatedAt: iso("2026-01-12") });
insert("AddOn", { id: "addon-b1", assetId: "asset-b", name: "B 镜头", type: null, amount: 100, purchaseDate: iso("2026-01-15"), purchaseChannel: null, orderNumber: null, includeInCost: true, description: null, attachment: null, included: true, createdAt: iso("2026-01-15"), updatedAt: iso("2026-01-15") });
insert("AddOn", { id: "addon-c1", assetId: "asset-c", name: "C 手柄", type: null, amount: 100, purchaseDate: iso("2026-01-08"), purchaseChannel: null, orderNumber: null, includeInCost: true, description: null, attachment: null, included: true, createdAt: iso("2026-01-08"), updatedAt: iso("2026-01-08") });

insert("MaintenanceRecord", { id: "main-a1", assetId: "asset-a", date: iso("2026-02-01"), type: "维修", cost: 200, includeInCost: true, provider: null, description: null, attachment: null, createdAt: iso("2026-02-01"), updatedAt: iso("2026-02-01") });
insert("MaintenanceRecord", { id: "main-a2", assetId: "asset-a", date: iso("2026-02-10"), type: "保养", cost: 0, includeInCost: false, provider: null, description: null, attachment: null, createdAt: iso("2026-02-10"), updatedAt: iso("2026-02-10") });

// 订阅账单
const bills = [
  { id: "bill-s1-01", assetId: "sub-s1", billDate: iso("2026-01-05"), amount: 30, periodStart: null, periodEnd: null, status: "paid", currency: "CNY", paymentMethod: null, note: null, createdAt: iso("2026-01-05"), updatedAt: iso("2026-01-05") },
  { id: "bill-s1-02", assetId: "sub-s1", billDate: iso("2026-02-05"), amount: 30, periodStart: null, periodEnd: null, status: "paid", currency: "CNY", paymentMethod: null, note: null, createdAt: iso("2026-02-05"), updatedAt: iso("2026-02-05") },
  { id: "bill-s1-03", assetId: "sub-s1", billDate: iso("2026-03-05"), amount: 30, periodStart: null, periodEnd: null, status: "failed", currency: "CNY", paymentMethod: null, note: null, createdAt: iso("2026-03-05"), updatedAt: iso("2026-03-05") },
  { id: "bill-s2-01", assetId: "sub-s2", billDate: iso("2026-03-10"), amount: 120, periodStart: iso("2026-03-10"), periodEnd: iso("2027-03-10"), status: "paid", currency: "CNY", paymentMethod: null, note: null, createdAt: iso("2026-03-10"), updatedAt: iso("2026-03-10") },
  { id: "bill-s3-01", assetId: "sub-s3", billDate: iso("2026-02-10"), amount: 20, periodStart: null, periodEnd: null, status: "paid", currency: "CNY", paymentMethod: null, note: null, createdAt: iso("2026-02-10"), updatedAt: iso("2026-02-10") },
  { id: "bill-s4-01", assetId: "sub-s4", billDate: iso("2026-01-15"), amount: 300, periodStart: null, periodEnd: null, status: "paid", currency: "CNY", paymentMethod: null, note: null, createdAt: iso("2026-01-15"), updatedAt: iso("2026-01-15") },
];
for (const bill of bills) insert("SubscriptionBill", bill);

// 游戏（档案 + 多持有版本，与 src/lib/statistics/test-fixtures.ts 口径一致）
// 合计：累计投入 928 / 当前持有投入 628 / 历史真实成本 728（回收 200）
const gameBase = { originalTitle: null, sortTitle: null, description: null, coverImage: null, heroImage: null, externalCoverUrl: null, imageSyncedAt: null, developer: null, publisher: null, releaseDate: null, notes: null, deletedAt: null, createdAt: iso("2026-01-01"), updatedAt: iso("2026-01-01") };

const games = [
  { id: "game-multi", title: "G1 多版本游戏", genres: "RPG,Adventure", playStatus: "FINISHED", rating: 8.5, ...gameBase },
  { id: "game-sold", title: "G2 已卖出游戏", genres: "Action", playStatus: "FINISHED", rating: 7, ...gameBase },
  { id: "game-free", title: "G3 免费领取游戏", genres: "Indie", playStatus: "PLAYING", rating: null, ...gameBase },
  { id: "game-sub", title: "G4 订阅游戏", genres: "Strategy", playStatus: "BACKLOG", rating: null, ...gameBase },
  { id: "game-backlog", title: "G5 未评分游戏", genres: "Indie", playStatus: "BACKLOG", rating: null, ...gameBase },
  { id: "game-rated", title: "G6 高分游戏", genres: "RPG", playStatus: "COMPLETED", rating: 9.5, ...gameBase },
  { id: "game-wish", title: "G7 愿望单游戏", genres: "Simulation", playStatus: "BACKLOG", rating: null, ...gameBase },
];
for (const game of games) insert("Game", game);

// 持有版本（ownershipStatus 全大写：ACTIVE / SOLD）
const ownershipBase = { editionName: null, region: null, store: null, purchaseChannel: null, orderNumber: null, originalPrice: null, originalCurrency: null, soldOriginalPrice: null, soldOriginalCurrency: null, soldChannel: null, wishTargetPriceSnapshot: null, wishTargetCurrencySnapshot: null, deletedAt: null, createdAt: iso("2026-01-01"), updatedAt: iso("2026-01-01") };
const ownerships = [
  { id: "own-multi-steam", gameId: "game-multi", platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", ownershipStatus: "ACTIVE", originalPrice: 68, originalCurrency: "CNY", paidAmountCny: 68, purchaseDate: iso("2026-01-10"), ...ownershipBase },
  { id: "own-multi-switch", gameId: "game-multi", platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", ownershipStatus: "ACTIVE", originalPrice: 380, originalCurrency: "CNY", paidAmountCny: 350, purchaseDate: iso("2026-02-10"), ...ownershipBase },
  { id: "own-sold", gameId: "game-sold", platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", ownershipStatus: "SOLD", originalPrice: 300, originalCurrency: "CNY", paidAmountCny: 300, purchaseDate: iso("2026-01-15"), soldAmountCny: 200, soldDate: iso("2026-03-10"), soldChannel: "闲鱼", ...ownershipBase },
  { id: "own-free", gameId: "game-free", platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "FREE_CLAIM", ownershipStatus: "ACTIVE", paidAmountCny: 0, purchaseDate: iso("2026-02-01"), ...ownershipBase },
  { id: "own-sub", gameId: "game-sub", platform: "PS5", mediaFormat: "DIGITAL", acquisitionType: "SUBSCRIPTION", ownershipStatus: "ACTIVE", paidAmountCny: 0, purchaseDate: iso("2026-03-01"), ...ownershipBase },
  { id: "own-backlog", gameId: "game-backlog", platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", ownershipStatus: "ACTIVE", originalPrice: 60, originalCurrency: "CNY", paidAmountCny: 60, purchaseDate: iso("2026-02-20"), ...ownershipBase },
  { id: "own-rated", gameId: "game-rated", platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", ownershipStatus: "ACTIVE", originalPrice: 120, originalCurrency: "CNY", paidAmountCny: 120, purchaseDate: iso("2026-01-20"), ...ownershipBase },
];
for (const ownership of ownerships) insert("GameOwnership", ownership);

// 追加消费（挂在持有版本下）
const addOnBase = { originalAmount: null, originalCurrency: null, purchaseChannel: null, orderNumber: null, description: null, attachment: null, deletedAt: null, createdAt: iso("2026-01-01"), updatedAt: iso("2026-01-01") };
insert("GameAddOn", { id: "dlc-free-1", ownershipId: "own-free", name: "G3 付费 DLC", type: "DLC", originalAmount: 30, originalCurrency: "CNY", paidAmountCny: 30, purchaseDate: iso("2026-02-15"), includeInCost: true, ...addOnBase });

// 愿望单（独立于持有版本）
insert("GameWish", { id: "wish-1", gameId: "game-wish", desiredPlatform: "Switch", priority: "HIGH", targetPrice: 350, targetCurrency: "CNY", notes: null, createdAt: iso("2026-03-05"), updatedAt: iso("2026-03-05") });

db.close();
console.log("[setup-statistics-e2e] 已重建 data/seesum-e2e.db 并写入统计 fixture");
