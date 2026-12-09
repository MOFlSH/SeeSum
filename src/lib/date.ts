export const DAY_MS = 86400000;

/** Signed calendar-day difference for deadlines, without DST-length or time-of-day drift. */
export function signedDaysBetween(start: Date | string, end: Date | string) {
  const from = new Date(start);
  const to = new Date(end);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  const calendarTime = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((calendarTime(to) - calendarTime(from)) / DAY_MS);
}

export function parseDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * 生命周期结束日。
 * 已结束状态必须依赖用户实际记录的日期；缺失时返回 null，让调用方明确提示补充，
 * 不能回退到今天，否则旧数据会被悄悄伪造出持续下降的日均成本。
 */
export function endDateForStatus(input: {
  status: string;
  soldDate?: Date | string | null;
  retiredDate?: Date | string | null;
  lostDate?: Date | string | null;
}) {
  if (input.status === "SOLD") return input.soldDate ? new Date(input.soldDate) : null;
  if (input.status === "RETIRED") return input.retiredDate ? new Date(input.retiredDate) : null;
  if (input.status === "LOST") return input.lostDate ? new Date(input.lostDate) : null;
  return new Date();
}

export const lifecycleDateLabels: Record<string, string> = {
  SOLD: "卖出日期",
  RETIRED: "退役日期",
  LOST: "丢失日期"
};

/** 已结束状态对应的日期字段，服役中返回 null。 */
export function lifecycleDateField(status: string) {
  if (status === "SOLD") return "soldDate" as const;
  if (status === "RETIRED") return "retiredDate" as const;
  if (status === "LOST") return "lostDate" as const;
  return null;
}

export function daysBetween(start?: Date | string | null, end?: Date | string | null) {
  if (!start) return null;
  const from = new Date(start);
  const to = end ? new Date(end) : new Date();
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  from.setHours(0, 0, 0, 0);
  to.setHours(0, 0, 0, 0);
  return Math.max(0, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
}

export function positiveDaysBetween(start?: Date | string | null, end?: Date | string | null) {
  const days = end ? daysBetween(start, end) : null;
  return days && days > 0 ? days : null;
}

export function heldDays(start?: Date | string | null, end?: Date | string | null) {
  return Math.max(1, daysBetween(start, end ?? new Date()) ?? 1);
}

export function inclusiveDays(start?: Date | string | null, end: Date | string = new Date()) {
  if (!start) return 1;
  const from = new Date(start);
  if (Number.isNaN(from.getTime())) return 1;
  from.setHours(0, 0, 0, 0);
  const to = new Date(end);
  if (Number.isNaN(to.getTime())) return 1;
  to.setHours(0, 0, 0, 0);
  return Math.max(1, Math.floor((to.getTime() - from.getTime()) / DAY_MS) + 1);
}
