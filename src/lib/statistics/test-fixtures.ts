/**
 * 统计纯函数的固定测试数据（fixture）
 *
 * 所有日期基于固定时间点 `STATISTICS_FIXTURE_NOW = 2026-03-31T00:00:00.000Z`。
 * 纯函数必须显式接收 now，禁止在测试中依赖系统时间。
 *
 * 行类型同时作为统计纯函数 / repository 的行契约：
 * - 只包含统计计算需要的窄字段；
 * - 不携带 Prisma 实例、Decimal、Date 序列化问题（测试中使用 Date 对象）。
 */
export const STATISTICS_FIXTURE_NOW = new Date("2026-03-31T00:00:00.000Z");

export function iso(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/* ===================== 实物资产 ===================== */

export type AssetStatisticRow = {
  id: string;
  name: string;
  status: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  price: number;
  purchaseDate: Date | null;
  soldDate: Date | null;
  soldPrice: number | null;
  retiredDate: Date | null;
  lostDate: Date | null;
  categoryId: string | null;
  locationId: string | null;
  deletedAt: Date | null;
};

export type AssetAddOnStatisticRow = {
  id: string;
  assetId: string;
  name: string;
  amount: number;
  purchaseDate: Date | null;
  includeInCost: boolean;
};

export type AssetMaintenanceStatisticRow = {
  id: string;
  assetId: string;
  date: Date;
  cost: number;
  includeInCost: boolean;
};

/**
 * 实物资产 fixture（测试方案 5.1）
 *
 * A 笔记本 ACTIVE 1000 + 计入附加 100 + 不计附加 50 + 计入维护 200
 * B 相机   RETIRED 600 + 计入附加 100
 * C 主机   SOLD 1000 + 计入附加 100，03-15 卖出 700
 * D 耳机   LOST 400
 * E 无日期资产 ACTIVE 300，无购买日期
 */
export const fixtureAssets: AssetStatisticRow[] = [
  {
    id: "asset-a",
    name: "A 笔记本",
    status: "ACTIVE",
    price: 1000,
    purchaseDate: iso("2026-01-01"),
    soldDate: null,
    soldPrice: null,
    retiredDate: null,
    lostDate: null,
    categoryId: "cat-electronics",
    locationId: "loc-home",
    deletedAt: null,
  },
  {
    id: "asset-b",
    name: "B 相机",
    status: "RETIRED",
    price: 600,
    purchaseDate: iso("2026-01-05"),
    soldDate: null,
    soldPrice: null,
    retiredDate: iso("2026-03-01"),
    lostDate: null,
    categoryId: "cat-camera",
    locationId: "loc-home",
    deletedAt: null,
  },
  {
    id: "asset-c",
    name: "C 主机",
    status: "SOLD",
    price: 1000,
    purchaseDate: iso("2026-01-01"),
    soldDate: iso("2026-03-15"),
    soldPrice: 700,
    retiredDate: null,
    lostDate: null,
    categoryId: "cat-console",
    locationId: "loc-study",
    deletedAt: null,
  },
  {
    id: "asset-d",
    name: "D 耳机",
    status: "LOST",
    price: 400,
    purchaseDate: iso("2026-02-01"),
    soldDate: null,
    soldPrice: null,
    retiredDate: null,
    lostDate: iso("2026-03-20"),
    categoryId: "cat-audio",
    locationId: null,
    deletedAt: null,
  },
  {
    id: "asset-e",
    name: "E 无日期资产",
    status: "ACTIVE",
    price: 300,
    purchaseDate: null,
    soldDate: null,
    soldPrice: null,
    retiredDate: null,
    lostDate: null,
    categoryId: "cat-other",
    locationId: null,
    deletedAt: null,
  },
];

export const fixtureAssetAddOns: AssetAddOnStatisticRow[] = [
  // A 计入成本附加项 100（01-10）
  {
    id: "addon-a1",
    assetId: "asset-a",
    name: "A 内存升级",
    amount: 100,
    purchaseDate: iso("2026-01-10"),
    includeInCost: true,
  },
  // A 不计入成本附加项 50（不进入任何投入指标）
  {
    id: "addon-a2",
    assetId: "asset-a",
    name: "A 装饰贴纸",
    amount: 50,
    purchaseDate: iso("2026-01-12"),
    includeInCost: false,
  },
  // B 计入成本附加项 100
  {
    id: "addon-b1",
    assetId: "asset-b",
    name: "B 镜头",
    amount: 100,
    purchaseDate: iso("2026-01-15"),
    includeInCost: true,
  },
  // C 计入成本附加项 100
  {
    id: "addon-c1",
    assetId: "asset-c",
    name: "C 手柄",
    amount: 100,
    purchaseDate: iso("2026-01-08"),
    includeInCost: true,
  },
];

export const fixtureAssetMaintenance: AssetMaintenanceStatisticRow[] = [
  // A 计入成本维护 200（02-01）
  {
    id: "main-a1",
    assetId: "asset-a",
    date: iso("2026-02-01"),
    cost: 200,
    includeInCost: true,
  },
  // A 不计入成本维护 0（不计入，且金额为 0 不产生影响）
  {
    id: "main-a2",
    assetId: "asset-a",
    date: iso("2026-02-10"),
    cost: 0,
    includeInCost: false,
  },
];

/* ===================== 订阅 ===================== */

export type SubscriptionStatisticRow = {
  id: string;
  name: string;
  status: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  subStatus: string | null; // trialing / active / paused / cancelled / expired / lifetime
  billingCycle: string | null; // MONTHLY / QUARTERLY / HALF_YEARLY / YEARLY / ONE_TIME / CUSTOM
  price: number;
  purchaseDate: Date | null;
  nextRenewalDate: Date | null;
  serviceExpiresAt?: Date | null;
  serviceExpirySource?: string | null;
  renewalDateSource?: string | null;
  renewalPrice?: number | null;
  renewalMode?: string | null;
  autoRenew: boolean;
  subscriptionSource: string | null;
  paymentMethod: string | null;
  usageFrequency: string | null;
  deletedAt: Date | null;
};

export type SubscriptionBillStatisticRow = {
  id: string;
  assetId: string;
  billDate: Date;
  amount: number;
  periodStart: Date | null;
  periodEnd: Date | null;
  status: string; // upcoming / paid / failed / refunded / skipped
};

/**
 * 订阅 fixture（测试方案 5.2）
 *
 * S1 云服务   ACTIVE / MONTHLY 30，01-05 paid、02-05 paid、03-05 failed
 * S2 年度工具 ACTIVE / YEARLY 120，03-10 paid 120（完整周期 1 年）
 * S3 已取消   cancelled / MONTHLY 20，02-10 paid 20
 * S4 买断软件 ACTIVE / ONE_TIME 300，01-15 paid 300
 * S5 无账单   ACTIVE / MONTHLY 10，无账单
 */
export const fixtureSubscriptions: SubscriptionStatisticRow[] = [
  {
    id: "sub-s1",
    name: "S1 云服务",
    status: "ACTIVE",
    subStatus: "active",
    billingCycle: "MONTHLY",
    price: 30,
    purchaseDate: iso("2026-01-01"),
    nextRenewalDate: iso("2026-04-05"),
    autoRenew: true,
    subscriptionSource: "official",
    paymentMethod: "wechat",
    usageFrequency: "daily",
    deletedAt: null,
  },
  {
    id: "sub-s2",
    name: "S2 年度工具",
    status: "ACTIVE",
    subStatus: "active",
    billingCycle: "YEARLY",
    price: 120,
    purchaseDate: iso("2026-03-10"),
    nextRenewalDate: iso("2027-03-10"),
    autoRenew: true,
    subscriptionSource: "official",
    paymentMethod: "alipay",
    usageFrequency: "weekly",
    deletedAt: null,
  },
  {
    id: "sub-s3",
    name: "S3 已取消服务",
    status: "ACTIVE",
    subStatus: "cancelled",
    billingCycle: "MONTHLY",
    price: 20,
    purchaseDate: iso("2026-01-10"),
    nextRenewalDate: null,
    autoRenew: false,
    subscriptionSource: "app_store",
    paymentMethod: null,
    usageFrequency: "rarely",
    deletedAt: null,
  },
  {
    id: "sub-s4",
    name: "S4 买断软件",
    status: "ACTIVE",
    subStatus: "active",
    billingCycle: "ONE_TIME",
    price: 300,
    purchaseDate: iso("2026-01-15"),
    nextRenewalDate: null,
    autoRenew: false,
    subscriptionSource: "official",
    paymentMethod: null,
    usageFrequency: null,
    deletedAt: null,
  },
  {
    id: "sub-s5",
    name: "S5 无账单订阅",
    status: "ACTIVE",
    subStatus: "active",
    billingCycle: "MONTHLY",
    price: 10,
    purchaseDate: iso("2026-02-01"),
    nextRenewalDate: iso("2026-03-01"),
    autoRenew: true,
    subscriptionSource: "other",
    paymentMethod: null,
    usageFrequency: null,
    deletedAt: null,
  },
];

export const fixtureSubscriptionBills: SubscriptionBillStatisticRow[] = [
  { id: "bill-s1-01", assetId: "sub-s1", billDate: iso("2026-01-05"), amount: 30, periodStart: null, periodEnd: null, status: "paid" },
  { id: "bill-s1-02", assetId: "sub-s1", billDate: iso("2026-02-05"), amount: 30, periodStart: null, periodEnd: null, status: "paid" },
  { id: "bill-s1-03", assetId: "sub-s1", billDate: iso("2026-03-05"), amount: 30, periodStart: null, periodEnd: null, status: "failed" },
  // S2 完整周期账单：优先用于周期估算
  { id: "bill-s2-01", assetId: "sub-s2", billDate: iso("2026-03-10"), amount: 120, periodStart: iso("2026-03-10"), periodEnd: iso("2027-03-10"), status: "paid" },
  { id: "bill-s3-01", assetId: "sub-s3", billDate: iso("2026-02-10"), amount: 20, periodStart: null, periodEnd: null, status: "paid" },
  { id: "bill-s4-01", assetId: "sub-s4", billDate: iso("2026-01-15"), amount: 300, periodStart: null, periodEnd: null, status: "paid" },
];

/* ===================== 游戏（档案 + 多持有版本） ===================== */

export type GameStatisticRow = {
  id: string;
  title: string;
  developer: string | null;
  publisher: string | null;
  releaseDate: Date | null;
  genres: string | null;
  playStatus: string; // BACKLOG / PLAYING / FINISHED / COMPLETED / PAUSED / DROPPED / ARCHIVED
  rating: number | null; // 1.0-10.0
  deletedAt: Date | null;
};

export type GameOwnershipStatisticRow = {
  id: string;
  gameId: string;
  platform: string;
  store: string | null;
  purchaseChannel: string | null;
  mediaFormat: string; // DIGITAL / CARTRIDGE / DISC
  acquisitionType: string; // PURCHASED / FREE_CLAIM / GIFT / SUBSCRIPTION / BORROWED
  ownershipStatus: string; // ACTIVE / SOLD / RETURNED / ACCESS_ENDED
  originalPrice: number | null;
  originalCurrency: string | null;
  paidAmountCny: number | null;
  purchaseDate: Date | null;
  soldAmountCny: number | null;
  soldDate: Date | null;
  soldChannel: string | null;
  deletedAt: Date | null;
  createdAt: Date;
};

export type GameAddOnStatisticRow = {
  id: string;
  ownershipId: string;
  name: string;
  type: string | null;
  originalAmount: number | null;
  originalCurrency: string | null;
  paidAmountCny: number;
  purchaseDate: Date | null;
  includeInCost: boolean;
  deletedAt: Date | null;
  refunds?: Array<{ amountCny: number; refundedAt: Date; deletedAt?: Date | null }>;
};

export type GameWishStatisticRow = {
  id: string;
  gameId: string;
  desiredPlatform: string | null;
  priority: string; // HIGH / MEDIUM / LOW
  targetPrice: number | null;
  targetCurrency: string | null;
  createdAt: Date;
};

/**
 * 游戏 fixture（档案 + 多版本，测试方案 5.3）
 *
 * game-multi   多版本：Steam 数字 68（01-10）+ Switch 卡带 350（02-10），FINISHED，评分 8.5
 * game-sold    实体已卖出：Switch 卡带 300（01-15），03-01 卖出 200，FINISHED，评分 7
 * game-free    免费领取：Steam 数字 0（02-01），另购 DLC 30（02-15 计入成本），PLAYING，未评分
 * game-sub     订阅获得：PS5 数字 0（03-01），BACKLOG，未评分
 * game-backlog 未评分已购：Steam 数字 60（02-20），BACKLOG，未评分
 * game-rated   高分：Steam 数字 120（01-20），COMPLETED，评分 9.5
 * game-wish    仅愿望单（HIGH / Switch / 目标 350 CNY），无持有版本，排除在资产统计外
 */
export const fixtureGames: GameStatisticRow[] = [
  {
    id: "game-multi",
    title: "G1 多版本游戏",
    developer: "DevA",
    publisher: "PubA",
    releaseDate: iso("2025-05-10"),
    genres: "RPG,Adventure",
    playStatus: "FINISHED",
    rating: 8.5,
    deletedAt: null,
  },
  {
    id: "game-sold",
    title: "G2 已卖出游戏",
    developer: "DevB",
    publisher: "PubB",
    releaseDate: iso("2024-11-01"),
    genres: "Action",
    playStatus: "FINISHED",
    rating: 7,
    deletedAt: null,
  },
  {
    id: "game-free",
    title: "G3 免费领取游戏",
    developer: "DevC",
    publisher: "PubC",
    releaseDate: iso("2025-08-20"),
    genres: "Indie",
    playStatus: "PLAYING",
    rating: null,
    deletedAt: null,
  },
  {
    id: "game-sub",
    title: "G4 订阅游戏",
    developer: "DevD",
    publisher: "PubD",
    releaseDate: iso("2026-01-05"),
    genres: "Strategy",
    playStatus: "BACKLOG",
    rating: null,
    deletedAt: null,
  },
  {
    id: "game-backlog",
    title: "G5 未评分游戏",
    developer: "DevE",
    publisher: "PubE",
    releaseDate: iso("2025-12-01"),
    genres: "Indie",
    playStatus: "BACKLOG",
    rating: null,
    deletedAt: null,
  },
  {
    id: "game-rated",
    title: "G6 高分游戏",
    developer: "DevF",
    publisher: "PubF",
    releaseDate: iso("2024-06-15"),
    genres: "RPG",
    playStatus: "COMPLETED",
    rating: 9.5,
    deletedAt: null,
  },
  {
    id: "game-wish",
    title: "G7 愿望单游戏",
    developer: null,
    publisher: null,
    releaseDate: null,
    genres: "Simulation",
    playStatus: "BACKLOG",
    rating: null,
    deletedAt: null,
  },
];

export const fixtureGameOwnerships: GameOwnershipStatisticRow[] = [
  {
    id: "own-multi-steam",
    gameId: "game-multi",
    platform: "Steam",
    store: "steam",
    purchaseChannel: null,
    mediaFormat: "DIGITAL",
    acquisitionType: "PURCHASED",
    ownershipStatus: "ACTIVE",
    originalPrice: 68,
    originalCurrency: "CNY",
    paidAmountCny: 68,
    purchaseDate: iso("2026-01-10"),
    soldAmountCny: null,
    soldDate: null,
    soldChannel: null,
    deletedAt: null,
    createdAt: iso("2026-01-10"),
  },
  {
    id: "own-multi-switch",
    gameId: "game-multi",
    platform: "Switch",
    store: "jd",
    purchaseChannel: "京东",
    mediaFormat: "CARTRIDGE",
    acquisitionType: "PURCHASED",
    ownershipStatus: "ACTIVE",
    originalPrice: 380,
    originalCurrency: "CNY",
    paidAmountCny: 350,
    purchaseDate: iso("2026-02-10"),
    soldAmountCny: null,
    soldDate: null,
    soldChannel: null,
    deletedAt: null,
    createdAt: iso("2026-02-10"),
  },
  {
    id: "own-sold",
    gameId: "game-sold",
    platform: "Switch",
    store: null,
    purchaseChannel: "线下",
    mediaFormat: "CARTRIDGE",
    acquisitionType: "PURCHASED",
    ownershipStatus: "SOLD",
    originalPrice: 300,
    originalCurrency: "CNY",
    paidAmountCny: 300,
    purchaseDate: iso("2026-01-15"),
    soldAmountCny: 200,
    soldDate: iso("2026-03-10"),
    soldChannel: "闲鱼",
    deletedAt: null,
    createdAt: iso("2026-01-15"),
  },
  {
    id: "own-free",
    gameId: "game-free",
    platform: "Steam",
    store: "steam",
    purchaseChannel: null,
    mediaFormat: "DIGITAL",
    acquisitionType: "FREE_CLAIM",
    ownershipStatus: "ACTIVE",
    originalPrice: null,
    originalCurrency: null,
    paidAmountCny: 0,
    purchaseDate: iso("2026-02-01"),
    soldAmountCny: null,
    soldDate: null,
    soldChannel: null,
    deletedAt: null,
    createdAt: iso("2026-02-01"),
  },
  {
    id: "own-sub",
    gameId: "game-sub",
    platform: "PS5",
    store: "psn",
    purchaseChannel: null,
    mediaFormat: "DIGITAL",
    acquisitionType: "SUBSCRIPTION",
    ownershipStatus: "ACTIVE",
    originalPrice: null,
    originalCurrency: null,
    paidAmountCny: 0,
    purchaseDate: iso("2026-03-01"),
    soldAmountCny: null,
    soldDate: null,
    soldChannel: null,
    deletedAt: null,
    createdAt: iso("2026-03-01"),
  },
  {
    id: "own-backlog",
    gameId: "game-backlog",
    platform: "Steam",
    store: "steam",
    purchaseChannel: null,
    mediaFormat: "DIGITAL",
    acquisitionType: "PURCHASED",
    ownershipStatus: "ACTIVE",
    originalPrice: 60,
    originalCurrency: "CNY",
    paidAmountCny: 60,
    purchaseDate: iso("2026-02-20"),
    soldAmountCny: null,
    soldDate: null,
    soldChannel: null,
    deletedAt: null,
    createdAt: iso("2026-02-20"),
  },
  {
    id: "own-rated",
    gameId: "game-rated",
    platform: "Steam",
    store: "steam",
    purchaseChannel: null,
    mediaFormat: "DIGITAL",
    acquisitionType: "PURCHASED",
    ownershipStatus: "ACTIVE",
    originalPrice: 120,
    originalCurrency: "CNY",
    paidAmountCny: 120,
    purchaseDate: iso("2026-01-20"),
    soldAmountCny: null,
    soldDate: null,
    soldChannel: null,
    deletedAt: null,
    createdAt: iso("2026-01-20"),
  },
];

export const fixtureGameAddOns: GameAddOnStatisticRow[] = [
  {
    id: "dlc-free-1",
    ownershipId: "own-free",
    name: "G3 付费 DLC",
    type: "DLC",
    originalAmount: 30,
    originalCurrency: "CNY",
    paidAmountCny: 30,
    purchaseDate: iso("2026-02-15"),
    includeInCost: true,
    deletedAt: null,
  },
];

export const fixtureGameWishes: GameWishStatisticRow[] = [
  {
    id: "wish-wish-1",
    gameId: "game-wish",
    desiredPlatform: "Switch",
    priority: "HIGH",
    targetPrice: 350,
    targetCurrency: "CNY",
    createdAt: iso("2026-03-05"),
  },
];
