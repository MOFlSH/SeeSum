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
  GameOwnershipStatisticRow,
  GameStatisticRow,
  GameWishStatisticRow,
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
  ownerships: GameOwnershipStatisticRow[];
  addOns: GameAddOnStatisticRow[];
  wishes: GameWishStatisticRow[];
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
      where: { asset: { deletedAt: null, isSubscription: false } },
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
      where: { asset: { deletedAt: null, isSubscription: false } },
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

/**
 * 订阅窄字段查询：isSubscription=true，并携带统计所需账单。
 *
 * 软删除的订阅也在这里返回：删除服务不等于退款，真实付款历史仍要进入
 * 期间付款、累计付款、趋势和排行。当前服务状态（活跃数量、周期折算、
 * 未来付款预算）由统计纯函数按 deletedAt 排除，查询层不再提前丢弃行。
 */
async function loadSubscriptionRows(): Promise<SubscriptionRows> {
  const [subscriptions, bills] = await Promise.all([
    prisma.asset.findMany({
      where: { isSubscription: true },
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
        serviceExpiresAt: true,
        renewalMode: true,
        renewalPrice: true,
        subscriptionSource: true,
        paymentMethod: true,
        usageFrequency: true,
        deletedAt: true,
      },
    }),
    prisma.subscriptionBill.findMany({
      where: { asset: { isSubscription: true } },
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

/** 游戏窄字段查询：档案 + 多持有版本 + 追加消费 + 愿望信息（仅统计所需字段） */
async function loadGameRows(): Promise<GameRows> {
  const [games, ownerships, addOns, wishes] = await Promise.all([
    prisma.game.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        title: true,
        developer: true,
        publisher: true,
        releaseDate: true,
        genres: true,
        playStatus: true,
        rating: true,
        deletedAt: true,
      },
    }),
    prisma.gameOwnership.findMany({
      where: { deletedAt: null, game: { deletedAt: null } },
      select: {
        id: true,
        gameId: true,
        platform: true,
        store: true,
        purchaseChannel: true,
        mediaFormat: true,
        acquisitionType: true,
        ownershipStatus: true,
        originalPrice: true,
        originalCurrency: true,
        paidAmountCny: true,
        purchaseDate: true,
        soldAmountCny: true,
        soldDate: true,
        soldChannel: true,
        deletedAt: true,
        createdAt: true,
      },
    }),
    prisma.gameAddOn.findMany({
      where: {
        deletedAt: null,
        ownership: { deletedAt: null, game: { deletedAt: null } }
      },
      select: {
        id: true,
        ownershipId: true,
        name: true,
        type: true,
        originalAmount: true,
        originalCurrency: true,
        paidAmountCny: true,
        purchaseDate: true,
        includeInCost: true,
        refunds: { where: { deletedAt: null }, select: { amountCny: true, refundedAt: true, deletedAt: true } },
        deletedAt: true,
      },
    }),
    prisma.gameWish.findMany({
      where: { game: { deletedAt: null } },
      select: {
        id: true,
        gameId: true,
        desiredPlatform: true,
        priority: true,
        targetPrice: true,
        targetCurrency: true,
        createdAt: true,
      },
    }),
  ]);
  return { games, ownerships, addOns, wishes };
}

/**
 * 最早业务事件日期：用于「全部」范围自动对齐粒度（含游戏持有版本购买/追加/卖出）。
 * 订阅账单包含已软删除的订阅，否则最早期的一笔付款会落在「全部」范围之外。
 */
async function earliestEventDate(): Promise<Date | null> {
  const [assetMin, addOnMin, maintenanceMin, subBillMin, ownershipMin, ownershipSoldMin, gameAddOnMin, refundMin] = await Promise.all([
    prisma.asset.aggregate({ where: { deletedAt: null }, _min: { purchaseDate: true } }),
    prisma.addOn.aggregate({ where: { asset: { deletedAt: null, isSubscription: false } }, _min: { purchaseDate: true } }),
    prisma.maintenanceRecord.aggregate({ where: { asset: { deletedAt: null, isSubscription: false } }, _min: { date: true } }),
    // 只按真实付款对齐范围：失败/待付账单不代表资金流，不应拉长时间轴。
    prisma.subscriptionBill.aggregate({ where: { asset: { isSubscription: true }, status: "paid" }, _min: { billDate: true } }),
    prisma.gameOwnership.aggregate({ where: { deletedAt: null, game: { deletedAt: null } }, _min: { purchaseDate: true } }),
    prisma.gameOwnership.aggregate({ where: { deletedAt: null, game: { deletedAt: null } }, _min: { soldDate: true } }),
    prisma.gameAddOn.aggregate({ where: { deletedAt: null, ownership: { deletedAt: null, game: { deletedAt: null } } }, _min: { purchaseDate: true } }),
    prisma.gameAddOnRefund.aggregate({ where: { deletedAt: null, addOn: { deletedAt: null, ownership: { deletedAt: null, game: { deletedAt: null } } } }, _min: { refundedAt: true } }),
  ]);

  const dates = [
    assetMin._min.purchaseDate,
    addOnMin._min.purchaseDate,
    maintenanceMin._min.date,
    subBillMin._min.billDate,
    ownershipMin._min.purchaseDate,
    ownershipSoldMin._min.soldDate,
    gameAddOnMin._min.purchaseDate,
    refundMin._min.refundedAt,
  ].filter((date): date is Date => !!date);

  return dates.length > 0 ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
}

export const prismaStatisticsRepository: StatisticsRepository = {
  loadAssetRows,
  loadSubscriptionRows,
  loadGameRows,
  earliestEventDate,
};

/** 缓存仅存活于当前请求，跨范围计算复用同一批行，写入后下一请求立即可见。 */
export function createRequestStatisticsRepository(source: StatisticsRepository): StatisticsRepository {
  let assets: ReturnType<StatisticsRepository["loadAssetRows"]> | undefined;
  let subscriptions: ReturnType<StatisticsRepository["loadSubscriptionRows"]> | undefined;
  let games: ReturnType<StatisticsRepository["loadGameRows"]> | undefined;
  let earliest: ReturnType<StatisticsRepository["earliestEventDate"]> | undefined;
  return {
    loadAssetRows: () => assets ??= source.loadAssetRows(),
    loadSubscriptionRows: () => subscriptions ??= source.loadSubscriptionRows(),
    loadGameRows: () => games ??= source.loadGameRows(),
    earliestEventDate: () => earliest ??= source.earliestEventDate(),
  };
}
