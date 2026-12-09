import Link from "next/link";
import { PaginationLinks } from "@/components/pagination-links";
import { getTimelinePage, getTimelineOptions, parseTimelineFilters } from "@/lib/timeline-service";
import { AssetCover } from "@/components/asset-cover";
import { GameCover } from "@/components/games/game-cover";
import { GamePlatformBadge } from "@/components/games/game-platform-badge";
import { Icon } from "@/components/icon";
import { TimelineFilterToolbar } from "@/components/timeline-filter-toolbar";
import { inclusiveDays } from "@/lib/date";
import { currency, dailyCost, dateText, gamePlayStatusLabel, statusLabel } from "@/lib/format";
import {
  timelineAmountMetric,
  timelineEventTypeLabel,
  timelineUsageEndDate,
  type TimelineEventType,
  type GameTimelineEvent,
  type TimelineEvent
} from "@/lib/timeline";

const eventClassName: Record<TimelineEventType, string> = {
  purchase: "event-purchase",
  sold: "event-sold",
  retired: "event-retired",
  lost: "event-lost",
  gameAcquired: "event-acquired",
  gameAddOnPurchased: "event-addon",
  gameRecovered: "event-recovered",
  gameAddOnRefunded: "event-refund"
};

const gameAmountLabel: Partial<Record<TimelineEventType, string>> = {
  gameAcquired: "购入金额",
  gameAddOnPurchased: "追加金额",
  gameRecovered: "回收金额",
  gameAddOnRefunded: "退款金额"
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
          <p>按时间回顾资产与游戏的购入、卖出、退役与游戏消费记录。</p>
        </div>
        {result.total > 0 && <span className="timeline-head-count">共 {result.total} 条记录</span>}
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
                <div className="timeline-group-head">
                  <h2>{timelineDateLabel(group.dateKey)}</h2>
                  <span className="timeline-group-count">{group.events.length} 条记录</span>
                </div>
                <div className="timeline-events">
                  {group.events.map((event) => {
                    if (event.source === "game") {
                      const gameEvent = event as GameTimelineEvent;
                      const game = gameEvent.game;
                      return (
                        <Link className={`timeline-event-card ${eventClassName[gameEvent.type]}`} href={`/games/${game.id}`} key={gameEvent.id}>
                          <GameCover src={game.coverImage} title={game.title} size="thumb" />
                          <div className="timeline-event-main">
                            <div className="timeline-event-title">
                              <span className="timeline-event-pill">{timelineEventTypeLabel(gameEvent.type)}</span>
                              <strong>{game.title}</strong>
                            </div>
                            <div className="timeline-event-meta">
                              {gameEvent.platform && <GamePlatformBadge platform={gameEvent.platform} variant="text" />}
                              <span className="timeline-meta-pill">{gamePlayStatusLabel[game.playStatus] ?? game.playStatus}</span>
                              {gameEvent.detail && (
                                <span className="timeline-meta-pill timeline-event-detail">{gameEvent.detail}</span>
                              )}
                            </div>
                          </div>
                          <div className="timeline-event-stats">
                            <span><em>{gameAmountLabel[gameEvent.type] ?? "金额"}</em><strong>{currency(gameEvent.amount)}</strong></span>
                          </div>
                        </Link>
                      );
                    }

                    const assetEvent = event as TimelineEvent;
                    const asset = assetEvent.asset;
                    const usedDays = asset.purchaseDate ? inclusiveDays(asset.purchaseDate, timelineUsageEndDate(assetEvent)) : null;
                    const costPerDay = dailyCost(asset);
                    const amountMetric = timelineAmountMetric(assetEvent);
                    return (
                      <Link className={`timeline-event-card ${eventClassName[event.type]}`} href={`/assets/${asset.id}`} key={event.id}>
                        <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="thumb" />
                        <div className="timeline-event-main">
                          <div className="timeline-event-title">
                            <span className="timeline-event-pill">{event.label}</span>
                            <strong>{asset.name}</strong>
                          </div>
                          <div className="timeline-event-meta">
                            <span className="timeline-meta-pill">{asset.category?.name ?? "未分类"}</span>
                            <span className="timeline-meta-pill">{statusLabel[asset.status] ?? asset.status}</span>
                            {asset.purchaseChannel && <span className="timeline-meta-pill">{asset.purchaseChannel}</span>}
                            {asset.location?.name && <span className="timeline-meta-pill">{asset.location.name}</span>}
                          </div>
                          {(event.type === "retired" || event.type === "lost") && asset.notes && (
                            <p className="timeline-event-note">{asset.notes}</p>
                          )}
                        </div>
                        <div className="timeline-event-stats">
                          <span><em>日均成本</em><strong>{costPerDay === null ? "—" : `${currency(costPerDay)} / 天`}</strong></span>
                          <span><em>{amountMetric.label}</em><strong>{currency(amountMetric.value)}</strong></span>
                          <span><em>已使用</em><strong>{usedDays === null ? "待补充购买日期" : `${usedDays} 天`}</strong></span>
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
