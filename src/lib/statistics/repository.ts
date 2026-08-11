/**
 * 统计服务端查询层（窄字段）
 *
 * 只查询统计计算需要的字段，不携带维护记录、附加项、账单等全量关系数组。
 * 返回的行类型与统计纯函数契约一致（test-fixtures 导出的行类型）。
 */
import { prisma } from "@/lib/prisma";
import type {
  AssetAddOnStatisticRow,
  AssetMaintenanceStatisticRow,
  AssetStatisticRow,
  GameAddOnStatisticRow,
  GameStatisticRow,
  SubscriptionBillStatisticRow,
  SubscriptionStatisticRow,
} from "./test-fixtures";

export type AssetRows = {
  assets: AssetStatisticRow[];
  addOns: AssetAddOnStatisticRow[];
  maintenance: AssetMaintenanceStatisticRow[];
  categoryNames?: Record<string, string>;
  locationNames?: Record<string, string>;
};

export type SubscriptionRows = {
  subscriptions: SubscriptionStatisticRow[];
  bills: SubscriptionBillStatisticRow[];
};

export type GameRows = {
  games: GameStatisticRow[];
  addOns: GameAddOnStatisticRow[];
};

export interface StatisticsRepository {
  loadAssetRows(): Promise<AssetRows>;
  loadSubscriptionRows(): Promise<SubscriptionRows>;
  loadGameRows(): Promise<GameRows>;
  earliestEventDate(): Promise<Date | null>;
}

/** 实物资产窄字段查询：排除订阅与软删除，只取统计字段 */
async function loadAssetRows(): Promise<AssetRows> {
  const [assets, addOns, maintenance, categories, locations] = await Promise.all([
    prisma.asset.findMany({
      where: { deletedAt: null, isSubscription: false },
      select: {
        id: true,
        name: true,
        status: true,
        price: true,
        purchaseDate: true,
        soldDate: true,
        soldPrice: true,
        retiredDate: true,
        lostDate: true,
        categoryId: true,
        locationId: true,
        deletedAt: true,
      },
    }),
    prisma.addOn.findMany({
      select: {
        id: true,
        assetId: true,
        name: true,
        amount: true,
        purchaseDate: true,
        includeInCost: true,
      },
    }),
    prisma.maintenanceRecord.findMany({
      select: {
        id: true,
        assetId: true,
        date: true,
        cost: true,
        includeInCost: true,
      },
    }),
    prisma.category.findMany({ select: { id: true, name: true } }),
    prisma.location.findMany({ select: { id: true, name: true } }),
  ]);
  return {
    assets,
    addOns,
    maintenance,
    categoryNames: Object.fromEntries(categories.map((c) => [c.id, c.name])),
    locationNames: Object.fromEntries(locations.map((l) => [l.id, l.name])),
  };
}

/** 订阅窄字段查询：isSubscription=true，并携带统计所需账单 */
async function loadSubscriptionRows(): Promise<SubscriptionRows> {
  const [subscriptions, bills] = await Promise.all([
    prisma.asset.findMany({
      where: { deletedAt: null, isSubscription: true },
      select: {
        id: true,
        name: true,
        status: true,
        subStatus: true,
        billingCycle: true,
        price: true,
        purchaseDate: true,
        nextRenewalDate: true,
        autoRenew: true,
        subscriptionSource: true,
        paymentMethod: true,
        usageFrequency: true,
        deletedAt: true,
      },
    }),
    prisma.subscriptionBill.findMany({
      select: {
        id: true,
        assetId: true,
        billDate: true,
        amount: true,
        periodStart: true,
        periodEnd: true,
        status: true,
      },
    }),
  ]);
  return { subscriptions, bills };
}

/** 游戏窄字段查询：排除软删除，携带统计所需追加内容 */
async function loadGameRows(): Promise<GameRows> {
  const [games, addOns] = await Promise.all([
    prisma.game.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        title: true,
        platform: true,
        store: true,
        mediaFormat: true,
        status: true,
        price: true,
        purchaseDate: true,
        soldDate: true,
        soldPrice: true,
        playtimeMinutes: true,
        genres: true,
        deletedAt: true,
      },
    }),
    prisma.gameAddOn.findMany({
      select: {
        id: true,
        gameId: true,
        name: true,
        type: true,
        amount: true,
        purchaseDate: true,
        includeInCost: true,
      },
    }),
  ]);
  return { games, addOns };
}

/** 最早业务事件日期：用于「全部」范围自动对齐粒度 */
async function earliestEventDate(): Promise<Date | null> {
  const [assetMin, addOnMin, maintenanceMin, subBillMin, gameMin, gameAddOnMin] = await Promise.all([
    prisma.asset.aggregate({ where: { deletedAt: null }, _min: { purchaseDate: true } }),
    prisma.addOn.aggregate({ _min: { purchaseDate: true } }),
    prisma.maintenanceRecord.aggregate({ _min: { date: true } }),
    prisma.subscriptionBill.aggregate({ _min: { billDate: true } }),
    prisma.game.aggregate({ where: { deletedAt: null }, _min: { purchaseDate: true } }),
    prisma.gameAddOn.aggregate({ _min: { purchaseDate: true } }),
  ]);

  const dates = [
    assetMin._min.purchaseDate,
    addOnMin._min.purchaseDate,
    maintenanceMin._min.date,
    subBillMin._min.billDate,
    gameMin._min.purchaseDate,
    gameAddOnMin._min.purchaseDate,
  ].filter((date): date is Date => !!date);

  return dates.length > 0 ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
}

export const prismaStatisticsRepository: StatisticsRepository = {
  loadAssetRows,
  loadSubscriptionRows,
  loadGameRows,
  earliestEventDate,
};
