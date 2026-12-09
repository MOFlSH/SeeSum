"use client";

import { useState } from "react";
import { DatePicker, isoDate } from "@/components/date-picker";
import Link from "next/link";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { timelineEventTypeLabel, type TimelineEventType, type TimelineSort } from "@/lib/timeline";
import { gamePlayStatusLabel, statusLabel } from "@/lib/format";

type TimelineCategoryOption = {
  id: string;
  name: string;
};

type TimelineFilterToolbarProps = {
  start: string;
  end: string;
  selectedType: TimelineEventType | "all";
  selectedCategoryId: string;
  selectedStatus: string;
  selectedPlatform: string;
  selectedGameStatus: string;
  sort: TimelineSort;
  search: string;
  categories: TimelineCategoryOption[];
  platforms: string[];
};

const eventTypeOptions = [
  { value: "all", label: "全部事件" },
  { value: "__asset", label: "资产事件", heading: true },
  ...(["purchase", "sold", "retired", "lost"] as const).map((type) => ({
    value: type,
    label: timelineEventTypeLabel(type)
  })),
  { value: "__game", label: "游戏事件", heading: true },
  ...(["gameAcquired", "gameAddOnPurchased", "gameRecovered", "gameAddOnRefunded"] as const).map((type) => ({
    value: type,
    label: timelineEventTypeLabel(type)
  }))
];

const assetStatusOptions = [
  { value: "all", label: "全部资产状态" },
  { value: "ACTIVE", label: statusLabel.ACTIVE },
  { value: "SOLD", label: statusLabel.SOLD },
  { value: "RETIRED", label: statusLabel.RETIRED },
  { value: "LOST", label: statusLabel.LOST }
];

const gameStatusOptions = [
  { value: "all", label: "全部游戏状态" },
  { value: "BACKLOG", label: gamePlayStatusLabel.BACKLOG },
  { value: "PLAYING", label: gamePlayStatusLabel.PLAYING },
  { value: "FINISHED", label: gamePlayStatusLabel.FINISHED },
  { value: "COMPLETED", label: gamePlayStatusLabel.COMPLETED },
  { value: "PAUSED", label: gamePlayStatusLabel.PAUSED },
  { value: "DROPPED", label: gamePlayStatusLabel.DROPPED },
  { value: "ARCHIVED", label: gamePlayStatusLabel.ARCHIVED }
];

const sortOptions = [
  { value: "desc", label: "最新优先" },
  { value: "asc", label: "最早优先" }
];

function displayDate(value: string) {
  return value.replaceAll("-", "/");
}

function dateRangeLabel(start: string, end: string) {
  if (start && end) return `${displayDate(start)} 至 ${displayDate(end)}`;
  if (start) return `${displayDate(start)} 起`;
  return `截至 ${displayDate(end)}`;
}

export function TimelineFilterToolbar({
  start,
  end,
  selectedType,
  selectedCategoryId,
  selectedStatus,
  selectedPlatform,
  selectedGameStatus,
  sort,
  search,
  categories,
  platforms
}: TimelineFilterToolbarProps) {
  const [type, setType] = useState(selectedType);
  const [categoryId, setCategoryId] = useState(selectedCategoryId);
  const [status, setStatus] = useState(selectedStatus);
  const [platform, setPlatform] = useState(selectedPlatform);
  const [gameStatus, setGameStatus] = useState(selectedGameStatus);
  const [sortValue, setSortValue] = useState(sort);

  const applied = {
    start,
    end,
    type: selectedType,
    categoryId: selectedCategoryId,
    status: selectedStatus,
    platform: selectedPlatform,
    gameStatus: selectedGameStatus,
    sort,
    search
  };

  /** 生成移除单个条件的链接；未传 page 时自动回到第一页。 */
  function timelineHref(overrides: Partial<typeof applied>) {
    const merged = { ...applied, ...overrides };
    const params = new URLSearchParams();
    if (merged.start) params.set("start", merged.start);
    if (merged.end) params.set("end", merged.end);
    if (merged.type !== "all") params.set("type", merged.type);
    if (merged.categoryId !== "all") params.set("categoryId", merged.categoryId);
    if (merged.status !== "all") params.set("status", merged.status);
    if (merged.platform !== "all") params.set("platform", merged.platform);
    if (merged.gameStatus !== "all") params.set("gameStatus", merged.gameStatus);
    if (merged.sort === "asc") params.set("sort", "asc");
    if (merged.search) params.set("search", merged.search);
    const query = params.toString();
    return query ? `/timeline?${query}` : "/timeline";
  }

  const activeFilters: Array<{ key: string; label: string; href: string }> = [];
  if (start || end) {
    activeFilters.push({ key: "date", label: dateRangeLabel(start, end), href: timelineHref({ start: "", end: "" }) });
  }
  if (selectedType !== "all") {
    activeFilters.push({ key: "type", label: timelineEventTypeLabel(selectedType), href: timelineHref({ type: "all" }) });
  }
  if (selectedCategoryId !== "all") {
    const categoryName = categories.find((item) => item.id === selectedCategoryId)?.name ?? "已选分类";
    activeFilters.push({ key: "category", label: categoryName, href: timelineHref({ categoryId: "all" }) });
  }
  if (selectedStatus !== "all") {
    activeFilters.push({
      key: "status",
      label: assetStatusOptions.find((item) => item.value === selectedStatus)?.label ?? selectedStatus,
      href: timelineHref({ status: "all" })
    });
  }
  if (selectedPlatform !== "all") {
    activeFilters.push({ key: "platform", label: selectedPlatform, href: timelineHref({ platform: "all" }) });
  }
  if (selectedGameStatus !== "all") {
    activeFilters.push({
      key: "gameStatus",
      label: gameStatusOptions.find((item) => item.value === selectedGameStatus)?.label ?? selectedGameStatus,
      href: timelineHref({ gameStatus: "all" })
    });
  }

  return (
    <form className="card timeline-toolbar" action="/timeline">
      <div className="timeline-toolbar-top">
        <label className="timeline-search-field" htmlFor="timeline-search">
          <span className="visually-hidden">搜索资产或游戏名称</span>
          <Icon name="search" size="card" />
          <input
            id="timeline-search"
            className="input"
            name="search"
            placeholder="搜索资产或游戏名称"
            defaultValue={search}
            autoComplete="off"
          />
        </label>
        <div className="timeline-toolbar-actions">
          <CustomSelect
            name="sort"
            ariaLabel="排序"
            value={sortValue}
            onChange={(value) => setSortValue(value as TimelineSort)}
            options={sortOptions}
          />
          <button className="btn" type="submit"><Icon name="filter-3" size="card" />筛选</button>
          <Link className="btn secondary" href="/timeline">重置</Link>
        </div>
      </div>

      <div className="timeline-filter-grid">
        <div className="timeline-field">
          <span className="timeline-field-label">起始时间</span>
          <DatePicker ariaLabel="起始时间" name="start" defaultValue={isoDate(start)} placeholder="选择起始日期" />
        </div>
        <div className="timeline-field">
          <span className="timeline-field-label">结束时间</span>
          <DatePicker ariaLabel="结束时间" name="end" defaultValue={isoDate(end)} placeholder="选择结束日期" />
        </div>
        <div className="timeline-field">
          <span className="timeline-field-label">事件类型</span>
          <CustomSelect
            name="type"
            ariaLabel="事件类型"
            className="timeline-event-type"
            value={type}
            onChange={(value) => setType(value as TimelineEventType | "all")}
            options={eventTypeOptions}
          />
        </div>
        <div className="timeline-field">
          <span className="timeline-field-label">资产分类</span>
          <CustomSelect
            name="categoryId"
            ariaLabel="资产分类"
            value={categoryId}
            onChange={setCategoryId}
            options={[{ value: "all", label: "全部分类" }, ...categories.map((item) => ({ value: item.id, label: item.name }))]}
          />
        </div>
        <div className="timeline-field">
          <span className="timeline-field-label">资产状态</span>
          <CustomSelect
            name="status"
            ariaLabel="资产状态"
            value={status}
            onChange={setStatus}
            options={assetStatusOptions}
          />
        </div>
        <div className="timeline-field">
          <span className="timeline-field-label">游戏平台</span>
          <CustomSelect
            name="platform"
            ariaLabel="游戏平台"
            value={platform}
            onChange={setPlatform}
            options={[{ value: "all", label: "全部平台" }, ...platforms.map((item) => ({ value: item, label: item }))]}
          />
        </div>
        <div className="timeline-field">
          <span className="timeline-field-label">游戏状态</span>
          <CustomSelect
            name="gameStatus"
            ariaLabel="游戏状态"
            value={gameStatus}
            onChange={setGameStatus}
            options={gameStatusOptions}
          />
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div className="timeline-active-filters" aria-label="已应用的筛选条件">
          <span className="timeline-active-label">已筛选</span>
          {activeFilters.map((filter) => (
            <Link className="timeline-filter-chip" href={filter.href} key={filter.key} title={`移除${filter.label}筛选`}>
              <span>{filter.label}</span>
              <Icon name="close" size={12} />
            </Link>
          ))}
          <Link className="timeline-filter-clear" href="/timeline">清空</Link>
        </div>
      )}
    </form>
  );
}
