import Link from "next/link";
import type { AssetStatus } from "@prisma/client";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { TimelineFilterToolbar } from "@/components/timeline-filter-toolbar";
import { prisma } from "@/lib/prisma";
import { currency, dailyCost, dateText, daysBetween, statusLabel } from "@/lib/format";
import {
  buildAssetTimelineEvents,
  groupTimelineEventList,
  timelineAmountMetric,
  timelineUsageEndDate,
  type TimelineEventType,
  type TimelineSort
} from "@/lib/timeline";

type TimelineSearchParams = {
  start?: string;
  end?: string;
  type?: string;
  categoryId?: string;
  status?: string;
  sort?: string;
  search?: string;
};

const eventTypes: Array<TimelineEventType | "all"> = ["all", "purchase", "sold", "retired", "lost"];
const assetStatuses = ["ACTIVE", "SOLD", "RETIRED", "LOST"] as const;
const eventClassName: Record<TimelineEventType, string> = {
  purchase: "purchase",
  sold: "sold",
  retired: "retired",
  lost: "lost"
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
  const sort: TimelineSort = firstParam(params.sort) === "asc" ? "asc" : "desc";
  const search = (firstParam(params.search) ?? "").trim();

  const [assets, categories] = await Promise.all([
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
    prisma.category.findMany({
      where: { isEnabled: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true }
    })
  ]);

  const events = buildAssetTimelineEvents(assets).filter((event) => {
    if (selectedType !== "all" && event.type !== selectedType) return false;
    return inDateRange(event.dateKey, start, end);
  });
  const groups = groupTimelineEventList(events, sort);

  return (
    <div className="timeline-page">
      <div className="page-head timeline-head">
        <div>
          <h1>资产时间线</h1>
          <p>按时间回顾资产的购入、卖出、退役与丢失记录。</p>
        </div>
      </div>

      <TimelineFilterToolbar
        start={start}
        end={end}
        selectedType={selectedType}
        selectedCategoryId={selectedCategoryId}
        selectedStatus={selectedStatus}
        sort={sort}
        search={search}
        categories={categories}
      />

      {groups.length === 0 ? (
        <section className="card timeline-empty">
          <div className="timeline-empty-icon"><Icon name="time" size={28} /></div>
          <strong>暂无时间线记录</strong>
          <p>添加资产或更新资产状态后，它们会出现在时间线中。</p>
          <Link className="btn btn-light" href="/assets">添加资产</Link>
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
                    const asset = event.asset;
                    const usedDays = daysBetween(asset.purchaseDate, timelineUsageEndDate(event));
                    const amountMetric = timelineAmountMetric(event);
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
