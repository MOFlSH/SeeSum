"use client";

import { useState } from "react";
import Link from "next/link";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { timelineEventTypeLabel, type TimelineEventType, type TimelineSort } from "@/lib/timeline";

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
  sort: TimelineSort;
  search: string;
  categories: TimelineCategoryOption[];
};

const eventTypes: Array<TimelineEventType | "all"> = ["all", "purchase", "sold", "retired", "lost"];
const statusOptions = [
  { value: "all", label: "全部状态" },
  { value: "ACTIVE", label: "服役中" },
  { value: "SOLD", label: "已卖出" },
  { value: "RETIRED", label: "已退役" },
  { value: "LOST", label: "丢失" }
];

export function TimelineFilterToolbar({
  start,
  end,
  selectedType,
  selectedCategoryId,
  selectedStatus,
  sort,
  search,
  categories
}: TimelineFilterToolbarProps) {
  const [type, setType] = useState(selectedType);
  const [categoryId, setCategoryId] = useState(selectedCategoryId);
  const [status, setStatus] = useState(selectedStatus);
  const [sortValue, setSortValue] = useState(sort);

  return (
    <form className="card timeline-toolbar" action="/timeline">
      <label>
        <span>起始时间</span>
        <input className="input" name="start" placeholder="YYYY-MM-DD" defaultValue={start} />
      </label>
      <label>
        <span>结束时间</span>
        <input className="input" name="end" placeholder="YYYY-MM-DD" defaultValue={end} />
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
        <span>分类</span>
        <CustomSelect
          name="categoryId"
          value={categoryId}
          onChange={setCategoryId}
          options={[{ value: "all", label: "全部分类" }, ...categories.map((item) => ({ value: item.id, label: item.name }))]}
        />
      </label>
      <label>
        <span>状态</span>
        <CustomSelect
          name="status"
          value={status}
          onChange={setStatus}
          options={statusOptions}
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
        <span>搜索资产名称</span>
        <input className="input" name="search" placeholder="名称 / 编号 / 序列号" defaultValue={search} />
      </label>
      <div className="timeline-toolbar-actions">
        <button className="btn" type="submit"><Icon name="filter-3" size="card" />筛选</button>
        <Link className="btn secondary" href="/timeline">重置</Link>
      </div>
    </form>
  );
}
