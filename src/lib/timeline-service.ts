import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";
import { buildAssetTimelineEvents, buildGameTimelineEvents, groupUnifiedTimelineEventList,
  toDateKey, type TimelineEventType, type TimelineSort, type UnifiedTimelineEvent } from "./timeline";

const eventTypes = ["purchase", "sold", "retired", "lost", "gameAcquired", "gameAddOnPurchased", "gameRecovered", "gameAddOnRefunded"] as const;
const assetStatuses = ["ACTIVE", "SOLD", "RETIRED", "LOST"] as const;
const gameStatuses = ["BACKLOG", "PLAYING", "FINISHED", "COMPLETED", "PAUSED", "DROPPED", "ARCHIVED"] as const;
export type TimelineFilters = {
  start: string; end: string; type: TimelineEventType | "all"; categoryId: string; status: string;
  platform: string; gameStatus: string; search: string; sort: TimelineSort; page: number;
};
export const timelinePageSize = 48;

function dateInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T00:00:00`);
  return toDateKey(date) === value ? value : "";
}

export function parseTimelineFilters(params: Record<string, string | string[] | undefined>): TimelineFilters {
  const value = (key: string) => { const v = params[key]; return (Array.isArray(v) ? v[0] : v) ?? ""; };
  const page = Number(value("page"));
  return {
    start: dateInput(value("start")), end: dateInput(value("end")),
    type: eventTypes.includes(value("type") as TimelineEventType) ? value("type") as TimelineEventType : "all",
    categoryId: value("categoryId") || "all",
    status: assetStatuses.includes(value("status") as typeof assetStatuses[number]) ? value("status") : "all",
    platform: value("platform") || "all",
    gameStatus: gameStatuses.includes(value("gameStatus") as typeof gameStatuses[number]) ? value("gameStatus") : "all",
    search: value("search").trim(), sort: value("sort") === "asc" ? "asc" : "desc",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

type EventRef = { id: string; rowId: string; gameId?: string; addOnId?: string; type: TimelineEventType; date: Date | null };
type EventStream = { count: () => Promise<number>; read: (take: number, skip: number) => Promise<EventRef[]> };

/** 按日期从各事件来源限量读取索引，仅当前页加载实体和成本；不扫描完整关系数组。 */
export async function getTimelinePage(filters: TimelineFilters, db: PrismaClient = prisma) {
  const assetWhere: Prisma.AssetWhereInput = {
    deletedAt: null,
    ...(filters.categoryId !== "all" ? { categoryId: filters.categoryId } : {}),
    ...(filters.status !== "all" ? { status: filters.status as typeof assetStatuses[number] } : {}),
    ...(filters.search ? { OR: [{ name: { contains: filters.search } }, { assetCode: { contains: filters.search } }, { serialNumber: { contains: filters.search } }] } : {}),
  };
  const gameWhere: Prisma.GameWhereInput = {
    deletedAt: null,
    ...(filters.gameStatus !== "all" ? { playStatus: filters.gameStatus as typeof gameStatuses[number] } : {}),
    ...(filters.search ? { title: { contains: filters.search } } : {}),
  };
  const ownershipWhere: Prisma.GameOwnershipWhereInput = {
    deletedAt: null, game: gameWhere,
    ...(filters.platform !== "all" ? { platform: filters.platform } : {}),
  };
  const range: Prisma.DateTimeNullableFilter = {};
  if (filters.start) range.gte = new Date(`${filters.start}T00:00:00`);
  if (filters.end) {
    const nextDay = new Date(`${filters.end}T00:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    range.lt = nextDay;
  }
  const hasRange = Boolean(filters.start || filters.end);
  const streams: EventStream[] = [];
  const enabled = (type: TimelineEventType) => filters.type === "all" || filters.type === type;
  for (const [type, field, status] of [
    ["purchase", "purchaseDate", null], ["sold", "soldDate", "SOLD"],
    ["retired", "retiredDate", "RETIRED"], ["lost", "lostDate", "LOST"],
  ] as const) {
    if (!enabled(type)) continue;
    const where: Prisma.AssetWhereInput = { ...assetWhere,
      ...(status ? { AND: [{ status }] } : {}),
      [field]: hasRange ? range : type === "purchase" ? { not: null } : undefined,
    };
    streams.push({
      count: () => db.asset.count({ where }),
      read: async (take, skip) => (await db.asset.findMany({ where, take, skip,
        select: { id: true, purchaseDate: true, soldDate: true, retiredDate: true, lostDate: true },
        orderBy: [{ [field]: { sort: filters.sort, nulls: "last" } }, { id: "asc" }],
      })).map(row => ({ id: `${row.id}:${type}`, rowId: row.id, type, date: row[field] })),
    });
  }
  for (const [type, field] of [["gameAcquired", "purchaseDate"], ["gameRecovered", "soldDate"]] as const) {
    if (!enabled(type)) continue;
    const where: Prisma.GameOwnershipWhereInput = { ...ownershipWhere,
      ...(type === "gameRecovered" ? { ownershipStatus: "SOLD" } : {}),
      [field]: hasRange ? range : { not: null },
    };
    streams.push({
      count: () => db.gameOwnership.count({ where }),
      read: async (take, skip) => (await db.gameOwnership.findMany({ where, take, skip,
        select: { id: true, gameId: true, purchaseDate: true, soldDate: true },
        orderBy: [{ [field]: { sort: filters.sort, nulls: "last" } }, { id: "asc" }],
      })).map(row => ({ id: `${row.id}:${type}`, rowId: row.id, gameId: row.gameId, type, date: row[field] })),
    });
  }
  if (enabled("gameAddOnPurchased")) {
    const where: Prisma.GameAddOnWhereInput = { deletedAt: null, ownership: ownershipWhere, purchaseDate: hasRange ? range : { not: null } };
    streams.push({
      count: () => db.gameAddOn.count({ where }),
      read: async (take, skip) => (await db.gameAddOn.findMany({ where, take, skip,
        select: { id: true, purchaseDate: true, ownership: { select: { gameId: true } } },
        orderBy: [{ purchaseDate: filters.sort }, { id: "asc" }],
      })).map(row => ({ id: `${row.id}:gameAddOnPurchased`, rowId: row.id, gameId: row.ownership.gameId, type: "gameAddOnPurchased", date: row.purchaseDate })),
    });
  }

  if (enabled("gameAddOnRefunded")) {
    const where: Prisma.GameAddOnRefundWhereInput = { deletedAt: null, addOn: { deletedAt: null, ownership: ownershipWhere }, ...(hasRange ? { refundedAt: { ...(filters.start ? { gte: new Date(`${filters.start}T00:00:00`) } : {}), ...(range.lt ? { lt: range.lt as Date } : {}) } } : {}) };
    streams.push({
      count: () => db.gameAddOnRefund.count({ where }),
      read: async (take, skip) => (await db.gameAddOnRefund.findMany({ where, take, skip,
        select: { id: true, addOnId: true, refundedAt: true, addOn: { select: { ownership: { select: { gameId: true } } } } },
        orderBy: [{ refundedAt: filters.sort }, { id: "asc" }]
      })).map(row => ({ id: `${row.id}:gameAddOnRefunded`, rowId: row.id, addOnId: row.addOnId, gameId: row.addOn.ownership.gameId, type: "gameAddOnRefunded", date: row.refundedAt })),
    });
  }

  const counts = await Promise.all(streams.map(stream => stream.count()));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const page = Math.min(filters.page, Math.max(1, Math.ceil(total / timelinePageSize)));
  const offset = (page - 1) * timelinePageSize;
  // 单一事件来源直接用数据库 offset；混合来源只读取各来源可能进入当前页的窄索引。
  const refs = (await Promise.all(streams.map((stream, i) => !counts[i] ? [] :
    stream.read(streams.length === 1 ? timelinePageSize : offset + timelinePageSize, streams.length === 1 ? offset : 0)))).flat();
  refs.sort((a, b) => {
    if (!a.date && b.date) return 1;
    if (a.date && !b.date) return -1;
    const delta = (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0);
    return (filters.sort === "asc" ? delta : -delta) || (a.rowId < b.rowId ? -1 : a.rowId > b.rowId ? 1 : a.type < b.type ? -1 : a.type > b.type ? 1 : 0);
  });
  const selected = streams.length === 1 ? refs : refs.slice(offset, offset + timelinePageSize);
  const assetIds = selected.filter(row => !row.gameId).map(row => row.rowId);
  const gameIds = selected.flatMap(row => row.gameId ? [row.gameId] : []);
  const ownershipIds = selected.filter(row => row.type === "gameAcquired" || row.type === "gameRecovered").map(row => row.rowId);
  const refundIds = selected.filter(row => row.type === "gameAddOnRefunded").map(row => row.rowId);
  const addOnIds = selected.flatMap(row => row.type === "gameAddOnPurchased" ? [row.rowId] : row.addOnId ? [row.addOnId] : []);
  const [assets, games, addOnCosts, maintenanceCosts] = await Promise.all([
    assetIds.length ? db.asset.findMany({ where: { ...assetWhere, id: { in: assetIds } }, select: {
      id: true, name: true, status: true, price: true, purchaseDate: true, purchaseChannel: true, coverImage: true,
      notes: true, soldDate: true, soldPrice: true, retiredDate: true, lostDate: true,
      category: { select: { id: true, name: true } }, location: { select: { id: true, name: true } },
    } }) : [],
    gameIds.length ? db.game.findMany({ where: { ...gameWhere, id: { in: gameIds } }, select: {
      id: true, title: true, playStatus: true, coverImage: true,
      ownerships: { where: { ...ownershipWhere, OR: [{ id: { in: ownershipIds } }, { addOns: { some: { id: { in: addOnIds } } } }] }, select: {
        id: true, platform: true, paidAmountCny: true, purchaseDate: true, soldAmountCny: true, soldDate: true, ownershipStatus: true,
        addOns: { where: { deletedAt: null, id: { in: addOnIds } }, select: { id: true, name: true, paidAmountCny: true, purchaseDate: true, refunds: { where: { id: { in: refundIds }, deletedAt: null }, select: { id: true, amountCny: true, refundedAt: true } } } },
      } },
    } }) : [],
    assetIds.length ? db.addOn.groupBy({ by: ["assetId"], where: { assetId: { in: assetIds }, includeInCost: true }, _sum: { amount: true } }) : [],
    assetIds.length ? db.maintenanceRecord.groupBy({ by: ["assetId"], where: { assetId: { in: assetIds }, includeInCost: true }, _sum: { cost: true } }) : [],
  ]);
  const addOnByAsset = new Map(addOnCosts.map(row => [row.assetId, row._sum.amount ?? 0]));
  const maintenanceByAsset = new Map(maintenanceCosts.map(row => [row.assetId, row._sum.cost ?? 0]));
  const events: UnifiedTimelineEvent[] = [
    ...buildAssetTimelineEvents(assets.map(asset => ({ ...asset, costTotals: {
      addOnsIncluded: addOnByAsset.get(asset.id) ?? 0, maintenanceIncluded: maintenanceByAsset.get(asset.id) ?? 0,
    } }))).map(event => ({ ...event, source: "asset" as const })),
    ...buildGameTimelineEvents(games.map(game => ({ ...game, addOns: game.ownerships.flatMap(row => row.addOns) }))),
  ];
  const byId = new Map(events.map(event => [event.id, event]));
  const pageEvents = selected.flatMap(ref => { const event = byId.get(ref.id); return event ? [event] : []; });
  return { groups: groupUnifiedTimelineEventList(pageEvents, filters.sort), total, page, pageSize: timelinePageSize };
}

export async function getTimelineOptions(db: PrismaClient = prisma) {
  const [categories, platforms] = await Promise.all([
    db.category.findMany({ where: { isEnabled: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.gameOwnership.groupBy({ by: ["platform"], where: { deletedAt: null, game: { deletedAt: null } }, orderBy: { platform: "asc" } }),
  ]);
  return { categories, platforms: platforms.map(row => row.platform) };
}
