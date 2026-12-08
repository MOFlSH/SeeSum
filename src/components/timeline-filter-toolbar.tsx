"use client";

import { useState } from "react";
import { DatePicker, isoDate } from "@/components/date-picker";
import Link from "next/link";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { timelineEventTypeLabel, type TimelineEventType, type TimelineSort } from "@/lib/timeline";
import { gamePlayStatusLabel } from "@/lib/format";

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

const eventTypes: Array<TimelineEventType | "all"> = ["all", "purchase", "sold", "retired", "lost", "gameAcquired", "gameAddOnPurchased", "gameRecovered"];
const assetStatusOptions = [
  { value: "all", label: "全部状态" },
  { value: "ACTIVE", label: "服役中" },
  { value: "SOLD", label: "已卖出" },
  { value: "RETIRED", label: "已退役" },
  { value: "LOST", label: "丢失" }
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

  return (
    <form className="card timeline-toolbar" action="/timeline">
      <label>
        <span>起始时间</span>
        <DatePicker ariaLabel="起始时间" name="start" defaultValue={isoDate(start)} placeholder="选择起始日期" />
      </label>
      <label>
        <span>结束时间</span>
        <DatePicker ariaLabel="结束时间" name="end" defaultValue={isoDate(end)} placeholder="选择结束日期" />
      </label>
      <label>
        <span>事件类型</span>
        <CustomSelect
          name="type"
          value={type}
          onChange={(value) => setType(value as TimelineEventType | "all")}
          options={eventTypes.map((item) => ({ value: item, label: timelineEventTypeLabel(item) }))}
        />
      </label>
      <label>
        <span>资产分类</span>
        <CustomSelect
          name="categoryId"
          value={categoryId}
          onChange={setCategoryId}
          options={[{ value: "all", label: "全部分类" }, ...categories.map((item) => ({ value: item.id, label: item.name }))]}
        />
      </label>
      <label>
        <span>资产状态</span>
        <CustomSelect
          name="status"
          value={status}
          onChange={setStatus}
          options={assetStatusOptions}
        />
      </label>
      <label>
        <span>游戏平台</span>
        <CustomSelect
          name="platform"
          value={platform}
          onChange={setPlatform}
          options={[{ value: "all", label: "全部平台" }, ...platforms.map((p) => ({ value: p, label: p }))]}
        />
      </label>
      <label>
        <span>游戏状态</span>
        <CustomSelect
          name="gameStatus"
          value={gameStatus}
          onChange={setGameStatus}
          options={gameStatusOptions}
        />
      </label>
      <label>
        <span>排序</span>
        <CustomSelect
          name="sort"
          value={sortValue}
          onChange={(value) => setSortValue(value as TimelineSort)}
          options={[
            { value: "desc", label: "最新优先" },
            { value: "asc", label: "最早优先" }
          ]}
        />
      </label>
      <label className="timeline-search">
        <span>搜索名称</span>
        <input className="input" name="search" placeholder="资产名称 / 游戏名称" defaultValue={search} />
      </label>
      <div className="timeline-toolbar-actions">
        <button className="btn" type="submit"><Icon name="filter-3" size="card" />筛选</button>
        <Link className="btn secondary" href="/timeline">重置</Link>
      </div>
    </form>
  );
}
