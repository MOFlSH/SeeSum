import Link from "next/link";
import { PaginationLinks } from "@/components/pagination-links";
import { getTimelinePage, getTimelineOptions, parseTimelineFilters } from "@/lib/timeline-service";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { TimelineFilterToolbar } from "@/components/timeline-filter-toolbar";
import { currency, dailyCost, dateText, daysBetween, gamePlayStatusLabel, statusLabel } from "@/lib/format";
import {
  timelineAmountMetric,
  timelineUsageEndDate,
  type TimelineEventType,
  type GameTimelineEvent,
  type TimelineEvent
} from "@/lib/timeline";

const eventClassName: Record<TimelineEventType, string> = {
  purchase: "purchase",
  sold: "sold",
  retired: "retired",
  lost: "lost",
  gameAcquired: "gameAcquired",
  gameAddOnPurchased: "gameAddOnPurchased",
  gameRecovered: "gameRecovered"
};

function timelineDateLabel(dateKey: string | null) {
  if (!dateKey) return "日期未记录";
  return dateText(`${dateKey}T00:00:00`);
}

export default async function TimelinePage({
  searchParams
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const filters = parseTimelineFilters(params);
  const [result, options] = await Promise.all([getTimelinePage(filters), getTimelineOptions()]);
  const { groups } = result;
  const { start, end, type: selectedType, status: selectedStatus, categoryId: selectedCategoryId,
    platform: selectedPlatform, gameStatus: selectedGameStatus, sort, search } = filters;
  const hasFilters = Boolean(start || end || search || selectedType !== "all" || selectedStatus !== "all" ||
    selectedCategoryId !== "all" || selectedPlatform !== "all" || selectedGameStatus !== "all");

  return (
    <div className="timeline-page">
      <div className="page-head timeline-head">
        <div>
          <h1>资产时间线</h1>
          <p>按时间回顾资产与游戏的购入、卖出、退役与通关记录。</p>
        </div>
      </div>

      <TimelineFilterToolbar
        key={JSON.stringify(filters)}
        start={start}
        end={end}
        selectedType={selectedType}
        selectedCategoryId={selectedCategoryId}
        selectedStatus={selectedStatus}
        selectedPlatform={selectedPlatform}
        selectedGameStatus={selectedGameStatus}
        sort={sort}
        search={search}
        categories={options.categories}
        platforms={options.platforms}
      />

      {groups.length === 0 ? (
        <section className="card timeline-empty">
          <div className="timeline-empty-icon"><Icon name="time" size={28} /></div>
          <strong>{hasFilters ? "当前筛选下暂无时间线记录" : "暂无时间线记录"}</strong>
          <p>{hasFilters ? "调整日期或筛选条件，或重置筛选查看全部记录。" : "添加资产或游戏后，它们会出现在时间线中。"}</p>
          <div style={{ display: "flex", gap: 10 }}>
            {hasFilters ? <Link className="btn btn-light" href="/timeline">重置筛选</Link> : <>
              <Link className="btn btn-light" href="/assets">添加资产</Link>
              <Link className="btn btn-light" href="/games">添加游戏</Link>
            </>}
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
      <PaginationLinks {...result} path="/timeline" params={params} />
    </div>
  );
}
