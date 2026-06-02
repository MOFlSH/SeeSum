const DAY = 86400000;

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

export function inclusiveDays(start?: Date | string | null, end: Date = new Date()) {
  if (!start) return 0;
  const from = new Date(start);
  from.setHours(0, 0, 0, 0);
  const to = new Date(end);
  to.setHours(0, 0, 0, 0);
  return Math.max(1, Math.floor((to.getTime() - from.getTime()) / DAY) + 1);
}
