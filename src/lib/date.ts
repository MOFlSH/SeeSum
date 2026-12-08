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

export function endDateForStatus(input: {
  status: string;
  soldDate?: Date | string | null;
  retiredDate?: Date | string | null;
  lostDate?: Date | string | null;
}) {
  if (input.status === "SOLD" && input.soldDate) return new Date(input.soldDate);
  if (input.status === "RETIRED" && input.retiredDate) return new Date(input.retiredDate);
  if (input.status === "LOST" && input.lostDate) return new Date(input.lostDate);
  return new Date();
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
