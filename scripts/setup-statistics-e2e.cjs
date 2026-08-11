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
    for (const table of ["GameAddOn", "Game", "SubscriptionBill", "AddOn", "MaintenanceRecord", "Asset", "Location", "Category"]) {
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

// 游戏
const games = [
  { id: "game-g1", title: "G1 数字游戏", originalTitle: null, sortTitle: null, description: null, coverImage: null, heroImage: null, externalCoverUrl: null, imageSyncedAt: null, platform: "Steam", store: "steam", mediaFormat: "Digital", status: "FINISHED", price: 120, currency: "CNY", purchaseDate: iso("2026-01-01"), purchaseChannel: null, orderNumber: null, region: null, soldDate: null, soldPrice: null, soldChannel: null, developer: null, publisher: null, releaseDate: null, genres: "RPG,Adventure", playtimeMinutes: 600, startedAt: null, finishedAt: iso("2026-02-20"), lastPlayedAt: null, rating: null, worthKeeping: null, notes: null, deletedAt: null, createdAt: iso("2026-01-01"), updatedAt: iso("2026-01-01") },
  { id: "game-g2", title: "G2 实体游戏", originalTitle: null, sortTitle: null, description: null, coverImage: null, heroImage: null, externalCoverUrl: null, imageSyncedAt: null, platform: "Switch", store: "jd", mediaFormat: "Cartridge", status: "SOLD", price: 300, currency: "CNY", purchaseDate: iso("2026-01-15"), purchaseChannel: null, orderNumber: null, region: null, soldDate: iso("2026-03-01"), soldPrice: 200, soldChannel: null, developer: null, publisher: null, releaseDate: null, genres: "Action", playtimeMinutes: 300, startedAt: null, finishedAt: null, lastPlayedAt: null, rating: null, worthKeeping: null, notes: null, deletedAt: null, createdAt: iso("2026-01-15"), updatedAt: iso("2026-01-15") },
  { id: "game-g3", title: "G3 零时长游戏", originalTitle: null, sortTitle: null, description: null, coverImage: null, heroImage: null, externalCoverUrl: null, imageSyncedAt: null, platform: "Steam", store: "steam", mediaFormat: "Digital", status: "BACKLOG", price: 60, currency: "CNY", purchaseDate: iso("2026-02-01"), purchaseChannel: null, orderNumber: null, region: null, soldDate: null, soldPrice: null, soldChannel: null, developer: null, publisher: null, releaseDate: null, genres: "Indie", playtimeMinutes: 0, startedAt: null, finishedAt: null, lastPlayedAt: null, rating: null, worthKeeping: null, notes: null, deletedAt: null, createdAt: iso("2026-02-01"), updatedAt: iso("2026-02-01") },
  { id: "game-g4", title: "G4 愿望单", originalTitle: null, sortTitle: null, description: null, coverImage: null, heroImage: null, externalCoverUrl: null, imageSyncedAt: null, platform: "Steam", store: "steam", mediaFormat: "Digital", status: "WISHLIST", price: 200, currency: "CNY", purchaseDate: iso("2026-02-10"), purchaseChannel: null, orderNumber: null, region: null, soldDate: null, soldPrice: null, soldChannel: null, developer: null, publisher: null, releaseDate: null, genres: "Strategy", playtimeMinutes: 0, startedAt: null, finishedAt: null, lastPlayedAt: null, rating: null, worthKeeping: null, notes: null, deletedAt: null, createdAt: iso("2026-02-10"), updatedAt: iso("2026-02-10") },
];
for (const game of games) insert("Game", game);

insert("GameAddOn", { id: "dlc-g1-1", gameId: "game-g1", name: "G1 季票", type: "SeasonPass", amount: 30, purchaseDate: iso("2026-01-10"), purchaseChannel: null, orderNumber: null, includeInCost: true, description: null, attachment: null, createdAt: iso("2026-01-10"), updatedAt: iso("2026-01-10") });
insert("GameAddOn", { id: "dlc-g2-1", gameId: "game-g2", name: "G2 扩展包", type: "Expansion", amount: 50, purchaseDate: iso("2026-01-20"), purchaseChannel: null, orderNumber: null, includeInCost: true, description: null, attachment: null, createdAt: iso("2026-01-20"), updatedAt: iso("2026-01-20") });

db.close();
console.log("[setup-statistics-e2e] 已重建 data/seesum-e2e.db 并写入统计 fixture");
