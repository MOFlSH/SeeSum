import Link from "next/link";
import type { AssetStatus } from "@prisma/client";
import type { GamePlayStatus } from "@/lib/games/types";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { TimelineFilterToolbar } from "@/components/timeline-filter-toolbar";
import { prisma } from "@/lib/prisma";
import { currency, dailyCost, dateText, daysBetween, gamePlayStatusLabel, statusLabel } from "@/lib/format";
import {
  buildAssetTimelineEvents,
  buildGameTimelineEvents,
  groupUnifiedTimelineEventList,
  timelineAmountMetric,
  timelineUsageEndDate,
  type TimelineEventType,
  type TimelineSort,
  type UnifiedTimelineEvent,
  type GameTimelineEvent,
  type TimelineEvent
} from "@/lib/timeline";

const GAME_PLAY_STATUSES: GamePlayStatus[] = ["BACKLOG", "PLAYING", "FINISHED", "COMPLETED", "PAUSED", "DROPPED", "ARCHIVED"];

type TimelineSearchParams = {
  start?: string;
  end?: string;
  type?: string;
  categoryId?: string;
  status?: string;
  sort?: string;
  search?: string;
  platform?: string;
  gameStatus?: string;
};

const eventTypes: Array<TimelineEventType | "all"> = ["all", "purchase", "sold", "retired", "lost", "gameAcquired", "gameAddOnPurchased", "gameRecovered"];
const assetStatuses = ["ACTIVE", "SOLD", "RETIRED", "LOST"] as const;
const eventClassName: Record<TimelineEventType, string> = {
  purchase: "purchase",
  sold: "sold",
  retired: "retired",
  lost: "lost",
  gameAcquired: "gameAcquired",
  gameAddOnPurchased: "gameAddOnPurchased",
  gameRecovered: "gameRecovered"
};

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeDateInput(value?: string) {
  if (!value) return "";
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function inDateRange(dateKey: string | null, start: string, end: string) {
  if (!dateKey) return !start && !end;
  if (start && dateKey < start) return false;
  if (end && dateKey > end) return false;
  return true;
}

function isAssetStatus(value: string): value is AssetStatus {
  return assetStatuses.includes(value as AssetStatus);
}

function timelineDateLabel(dateKey: string | null) {
  if (!dateKey) return "日期未记录";
  return dateText(`${dateKey}T00:00:00`);
}

function gameDailyCost(game: { price: number; purchaseDate?: Date | string | null; status: string; soldDate?: Date | string | null; soldPrice?: number | null }) {
  const base = game.status === "SOLD" ? game.price - (game.soldPrice ?? 0) : game.price;
  const end = game.status === "SOLD" && game.soldDate ? new Date(game.soldDate) : new Date();
  const days = daysBetween(game.purchaseDate, end);
  return Math.max(0, base) / days;
}

export default async function TimelinePage({
  searchParams
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const start = normalizeDateInput(firstParam(params.start));
  const end = normalizeDateInput(firstParam(params.end));
  const selectedType = eventTypes.includes(firstParam(params.type) as TimelineEventType | "all")
    ? (firstParam(params.type) as TimelineEventType | "all")
    : "all";
  const selectedStatus = firstParam(params.status) ?? "all";
  const selectedCategoryId = firstParam(params.categoryId) ?? "all";
  const selectedPlatform = firstParam(params.platform) ?? "all";
  const selectedGameStatus = firstParam(params.gameStatus) ?? "all";
  const sort: TimelineSort = firstParam(params.sort) === "asc" ? "asc" : "desc";
  const search = (firstParam(params.search) ?? "").trim();

  const [assets, games, categories, platforms] = await Promise.all([
    prisma.asset.findMany({
      where: {
        deletedAt: null,
        ...(selectedCategoryId !== "all" ? { categoryId: selectedCategoryId } : {}),
        ...(isAssetStatus(selectedStatus) ? { status: selectedStatus } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { assetCode: { contains: search } },
                { serialNumber: { contains: search } }
              ]
            }
          : {})
      },
      select: {
        id: true,
        assetCode: true,
        name: true,
        status: true,
        price: true,
        purchaseDate: true,
        purchaseChannel: true,
        coverImage: true,
        notes: true,
        soldDate: true,
        soldPrice: true,
        retiredDate: true,
        lostDate: true,
        category: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } }
      },
      orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }]
    }),
    prisma.game.findMany({
      where: {
        deletedAt: null,
        ...(selectedGameStatus !== "all" && GAME_PLAY_STATUSES.includes(selectedGameStatus as GamePlayStatus) ? { playStatus: selectedGameStatus as GamePlayStatus } : {}),
        ...(selectedPlatform !== "all" ? { ownerships: { some: { deletedAt: null, platform: selectedPlatform } } } : {}),
        ...(search ? { title: { contains: search } } : {})
      },
      select: {
        id: true,
        title: true,
        playStatus: true,
        coverImage: true,
        ownerships: {
          where: { deletedAt: null },
          select: {
            id: true,
            platform: true,
            paidAmountCny: true,
            purchaseDate: true,
            soldAmountCny: true,
            soldDate: true,
            ownershipStatus: true,
            addOns: {
              where: { deletedAt: null },
              select: { id: true, name: true, paidAmountCny: true, purchaseDate: true }
            }
          }
        }
      },
      orderBy: { updatedAt: "desc" }
    }),
    prisma.category.findMany({
      where: { isEnabled: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true }
    }),
    prisma.gameOwnership.findMany({
      where: { deletedAt: null },
      select: { platform: true },
      distinct: ["platform"]
    })
  ]);

  const assetEvents = buildAssetTimelineEvents(assets).map((e) => ({ ...e, source: "asset" as const }));
  const timelineGames = games.map((g) => ({
    id: g.id,
    title: g.title,
    playStatus: g.playStatus,
    coverImage: g.coverImage,
    ownerships: g.ownerships.map((o) => ({
      id: o.id,
      platform: o.platform,
      paidAmountCny: o.paidAmountCny,
      purchaseDate: o.purchaseDate,
      soldAmountCny: o.soldAmountCny,
      soldDate: o.soldDate,
      ownershipStatus: o.ownershipStatus
    })),
    addOns: g.ownerships.flatMap((o) =>
      (o.addOns ?? []).map((a) => ({ id: a.id, name: a.name, paidAmountCny: a.paidAmountCny, purchaseDate: a.purchaseDate }))
    )
  }));
  const gameEvents = buildGameTimelineEvents(timelineGames);

  const allEvents: UnifiedTimelineEvent[] = [...assetEvents, ...gameEvents].filter((event) => {
    if (selectedType !== "all" && event.type !== selectedType) return false;
    return inDateRange(event.dateKey, start, end);
  });

  const groups = groupUnifiedTimelineEventList(allEvents, sort);

  return (
    <div className="timeline-page">
      <div className="page-head timeline-head">
        <div>
          <h1>资产时间线</h1>
          <p>按时间回顾资产与游戏的购入、卖出、退役与通关记录。</p>
        </div>
      </div>

      <TimelineFilterToolbar
        start={start}
        end={end}
        selectedType={selectedType}
        selectedCategoryId={selectedCategoryId}
        selectedStatus={selectedStatus}
        selectedPlatform={selectedPlatform}
        selectedGameStatus={selectedGameStatus}
        sort={sort}
        search={search}
        categories={categories}
        platforms={platforms.map((p) => p.platform)}
      />

      {groups.length === 0 ? (
        <section className="card timeline-empty">
          <div className="timeline-empty-icon"><Icon name="time" size={28} /></div>
          <strong>暂无时间线记录</strong>
          <p>添加资产或游戏后，它们会出现在时间线中。</p>
          <div style={{ display: "flex", gap: 10 }}>
            <Link className="btn btn-light" href="/assets">添加资产</Link>
            <Link className="btn btn-light" href="/games">添加游戏</Link>
          </div>
        </section>
      ) : (
        <section className="timeline-list" aria-label="资产生命周期事件">
          {groups.map((group) => (
            <div className="timeline-group" key={group.dateKey ?? "undated"}>
              <div className="timeline-node" aria-hidden="true"><span /></div>
              <div className="timeline-group-content">
                <h2>{timelineDateLabel(group.dateKey)}</h2>
                <div className="timeline-events">
                  {group.events.map((event) => {
                    if (event.source === "game") {
                      const gameEvent = event as GameTimelineEvent;
                      const game = gameEvent.game;
                      return (
                        <Link className={`timeline-event-card ${eventClassName[gameEvent.type]}`} href={`/games/${game.id}`} key={gameEvent.id}>
                          <div className={`game-card-cover timeline-game-cover`}>
                            {game.coverImage ? (
                              <img src={game.coverImage} alt={game.title} loading="lazy" decoding="async" />
                            ) : (
                              <div className="game-card-cover-fallback">
                                <Icon name="gamepad" size={24} />
                              </div>
                            )}
                          </div>
                          <div className="timeline-event-main">
                            <div className="timeline-event-title">
                              <span className={`timeline-event-pill ${eventClassName[gameEvent.type]}`}>{gameEvent.label}</span>
                              <strong>{game.title}</strong>
                            </div>
                            <div className="timeline-event-meta">
                              {gameEvent.platform && <span className="timeline-game-platform">{gameEvent.platform}</span>}
                              <span>{gamePlayStatusLabel[game.playStatus] ?? game.playStatus}</span>
                            </div>
                          </div>
                          <div className="timeline-event-stats">
                            <span><em>金额</em><strong>{currency(gameEvent.amount)}</strong></span>
                          </div>
                        </Link>
                      );
                    }

                    const assetEvent = event as TimelineEvent;
                    const asset = assetEvent.asset;
                    const usedDays = daysBetween(asset.purchaseDate, timelineUsageEndDate(assetEvent));
                    const amountMetric = timelineAmountMetric(assetEvent);
                    return (
                      <Link className={`timeline-event-card ${eventClassName[event.type]}`} href={`/assets/${asset.id}`} key={event.id}>
                        <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="thumb" />
                        <div className="timeline-event-main">
                          <div className="timeline-event-title">
                            <span className={`timeline-event-pill ${eventClassName[event.type]}`}>{event.label}</span>
                            <strong>{asset.name}</strong>
                          </div>
                          <div className="timeline-event-meta">
                            <span>{asset.category?.name ?? "未分类"}</span>
                            <span>{statusLabel[asset.status] ?? asset.status}</span>
                            {asset.purchaseChannel && <span>{asset.purchaseChannel}</span>}
                            {asset.location?.name && <span>{asset.location.name}</span>}
                          </div>
                          {(event.type === "retired" || event.type === "lost") && asset.notes && (
                            <p className="timeline-event-note">{asset.notes}</p>
                          )}
                        </div>
                        <div className="timeline-event-stats">
                          <span><em>日均成本</em><strong>{currency(dailyCost(asset))} / 天</strong></span>
                          <span><em>{amountMetric.label}</em><strong>{currency(amountMetric.value)}</strong></span>
                          <span><em>已使用</em><strong>{usedDays} 天</strong></span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
