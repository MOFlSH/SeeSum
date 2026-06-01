import { dateText } from "@/lib/format";

const DAY = 86400000;

type AnalysisInput = {
  purchaseDate?: Date | string | null;
  status: string;
  soldDate?: Date | string | null;
  retiredDate?: Date | string | null;
  lostDate?: Date | string | null;
  totalCost: number;
  targetDailyCost?: number | null;
};

type AnalysisEndDateInput = Pick<AnalysisInput, "status" | "soldDate" | "retiredDate" | "lostDate">;

type TargetGoalInput = {
  targetType?: string | null;
  targetValue?: number | string | null;
  targetUnit?: string | null;
  targetDailyCost?: number | string | null;
  totalCost: number;
};

export type DailyCostPoint = {
  name: string;
  date: string;
  day: number;
  value: number;
  target?: number;
};

export function analysisEndDate(input: AnalysisEndDateInput) {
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

function numeric(value?: number | string | null) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function valueToDays(value: number, unit?: string | null) {
  switch (unit) {
    case "HOUR": return value / 24;
    case "MONTH": return value * 30;
    case "YEAR": return value * 365;
    case "DAY":
    default:
      return value;
  }
}

function valueToDailyCost(value: number, unit?: string | null) {
  switch (unit) {
    case "HOUR": return value * 24;
    case "MONTH": return value / 30;
    case "YEAR": return value / 365;
    case "DAY":
    default:
      return value;
  }
}

export function targetDailyCostFromGoal(input: TargetGoalInput) {
  const targetValue = numeric(input.targetValue);
  if (input.targetType === "DAILY_COST" && targetValue) {
    return valueToDailyCost(targetValue, input.targetUnit);
  }
  if (input.targetType === "DAYS" && targetValue && input.totalCost > 0) {
    const targetDays = valueToDays(targetValue, input.targetUnit);
    return targetDays > 0 ? input.totalCost / targetDays : null;
  }
  return numeric(input.targetDailyCost);
}

export function buildDailyCostAnalysis(input: AnalysisInput) {
  if (!input.purchaseDate) return { reason: "missingPurchaseDate" as const };
  if (input.totalCost <= 0) return { reason: "missingCost" as const };

  const end = analysisEndDate(input);
  const heldDays = inclusiveDays(input.purchaseDate, end);
  const currentDailyCost = input.totalCost / heldDays;
  const targetDailyCost = input.targetDailyCost && input.targetDailyCost > 0 ? input.targetDailyCost : null;
  const targetDays = targetDailyCost ? Math.ceil(input.totalCost / targetDailyCost) : null;
  const progress = targetDays ? Math.min((heldDays / targetDays) * 100, 100) : null;
  const remainingDays = targetDays ? Math.max(targetDays - heldDays, 0) : null;
  const achieved = targetDailyCost ? currentDailyCost <= targetDailyCost : false;
  const targetDate = targetDays ? new Date(new Date(input.purchaseDate).setHours(0, 0, 0, 0) + (targetDays - 1) * DAY) : null;

  return {
    reason: null,
    heldDays,
    currentDailyCost,
    targetDailyCost,
    targetDays,
    progress,
    remainingDays,
    achieved,
    targetDate,
    chartData: buildDailyCostChartData(input.purchaseDate, heldDays, input.totalCost, targetDailyCost)
  };
}

export function buildDailyCostChartData(start: Date | string, heldDays: number, totalCost: number, targetDailyCost?: number | null): DailyCostPoint[] {
  const startDate = new Date(start);
  startDate.setHours(0, 0, 0, 0);
  const maxPoints = 120;
  const interval = heldDays <= maxPoints ? 1 : Math.ceil((heldDays - 1) / (maxPoints - 1));
  const days = new Set<number>([1, heldDays]);
  for (let day = 1; day <= heldDays; day += interval) days.add(day);

  return [...days].sort((a, b) => a - b).map((day) => {
    const date = new Date(startDate.getTime() + (day - 1) * DAY);
    return {
      name: day === heldDays ? "今天" : `${date.getMonth() + 1}.${date.getDate()}`,
      date: dateText(date),
      day,
      value: Number((totalCost / day).toFixed(2)),
      target: targetDailyCost ? Number(targetDailyCost.toFixed(2)) : undefined
    };
  });
}
