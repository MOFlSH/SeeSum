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

/* ===================== 游戏 ===================== */

export type GameStatisticRow = {
  id: string;
  title: string;
  platform: string;
  store: string | null;
  mediaFormat: string; // Digital / Cartridge / Disc / ...
  status: string; // WISHLIST / BACKLOG / PLAYING / FINISHED / COMPLETED / SOLD / ...
  price: number;
  purchaseDate: Date | null;
  soldDate: Date | null;
  soldPrice: number | null;
  playtimeMinutes: number;
  genres: string | null;
  deletedAt: Date | null;
};

export type GameAddOnStatisticRow = {
  id: string;
  gameId: string;
  name: string;
  type: string | null;
  amount: number;
  purchaseDate: Date | null;
  includeInCost: boolean;
};

/**
 * 游戏 fixture（测试方案 5.3）
 *
 * G1 数字游戏 FINISHED / Digital，本体 120 + 计入 DLC 30，游玩 10 小时
 * G2 实体游戏 SOLD / Cartridge，本体 300 + 计入 DLC 50，卖出 200，游玩 5 小时
 * G3 零时长游戏 BACKLOG / Digital，本体 60，游玩 0 小时
 * G4 愿望单 WISHLIST / Digital，本体 200
 */
export const fixtureGames: GameStatisticRow[] = [
  {
    id: "game-g1",
    title: "G1 数字游戏",
    platform: "Steam",
    store: "steam",
    mediaFormat: "Digital",
    status: "FINISHED",
    price: 120,
    purchaseDate: iso("2026-01-01"),
    soldDate: null,
    soldPrice: null,
    playtimeMinutes: 600, // 10 小时
    genres: "RPG,Adventure",
    deletedAt: null,
  },
  {
    id: "game-g2",
    title: "G2 实体游戏",
    platform: "Switch",
    store: "jd",
    mediaFormat: "Cartridge",
    status: "SOLD",
    price: 300,
    purchaseDate: iso("2026-01-15"),
    soldDate: iso("2026-03-01"),
    soldPrice: 200,
    playtimeMinutes: 300, // 5 小时
    genres: "Action",
    deletedAt: null,
  },
  {
    id: "game-g3",
    title: "G3 零时长游戏",
    platform: "Steam",
    store: "steam",
    mediaFormat: "Digital",
    status: "BACKLOG",
    price: 60,
    purchaseDate: iso("2026-02-01"),
    soldDate: null,
    soldPrice: null,
    playtimeMinutes: 0,
    genres: "Indie",
    deletedAt: null,
  },
  {
    id: "game-g4",
    title: "G4 愿望单",
    platform: "Steam",
    store: "steam",
    mediaFormat: "Digital",
    status: "WISHLIST",
    price: 200,
    purchaseDate: iso("2026-02-10"),
    soldDate: null,
    soldPrice: null,
    playtimeMinutes: 0,
    genres: "Strategy",
    deletedAt: null,
  },
];

export const fixtureGameAddOns: GameAddOnStatisticRow[] = [
  {
    id: "dlc-g1-1",
    gameId: "game-g1",
    name: "G1 季票",
    type: "SeasonPass",
    amount: 30,
    purchaseDate: iso("2026-01-10"),
    includeInCost: true,
  },
  {
    id: "dlc-g2-1",
    gameId: "game-g2",
    name: "G2 扩展包",
    type: "Expansion",
    amount: 50,
    purchaseDate: iso("2026-01-20"),
    includeInCost: true,
  },
];
