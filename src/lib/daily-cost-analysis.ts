import { endDateForStatus, inclusiveDays, lifecycleDateLabels, signedDaysBetween } from "@/lib/date";
import { dateText, statusLabel } from "@/lib/format";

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
  return endDateForStatus(input);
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

export type TargetProgress = {
  heldDays: number;
  targetDays: number;
  percentage: number;
  remainingDays: number;
  achieved: boolean;
  ended: boolean;
};

/**
 * 卡片进度条与详情页目标卡的唯一计算入口。
 * 传入的 totalCost 应为该资产当前口径的成本基数（已卖出时是真实成本）。
 */
export function buildTargetProgress(input: {
  purchaseDate?: Date | string | null;
  status: string;
  soldDate?: Date | string | null;
  retiredDate?: Date | string | null;
  lostDate?: Date | string | null;
  totalCost: number;
  targetType?: string | null;
  targetValue?: number | string | null;
  targetUnit?: string | null;
  targetDailyCost?: number | string | null;
}): TargetProgress | null {
  if (!input.purchaseDate) return null;
  const end = analysisEndDate(input);
  if (!end) return null;
  if ((signedDaysBetween(input.purchaseDate, end) ?? 0) < 0) return null;
  // 卖出盈利或零成本时没有可摊薄的成本，不展示负进度。
  const totalCost = Math.max(0, input.totalCost);
  if (totalCost <= 0) return null;

  const heldDays = inclusiveDays(input.purchaseDate, end);
  const targetDailyCost = targetDailyCostFromGoal({ ...input, totalCost });
  if (!targetDailyCost || !Number.isFinite(targetDailyCost) || targetDailyCost <= 0) return null;

  const targetDays = Math.ceil(totalCost / targetDailyCost);
  if (!Number.isFinite(targetDays) || targetDays <= 0) return null;

  return {
    heldDays,
    targetDays,
    percentage: Math.min(100, Math.max(0, (heldDays / targetDays) * 100)),
    remainingDays: Math.max(0, Math.ceil(targetDays - heldDays)),
    achieved: heldDays / targetDays >= 1,
    ended: input.status !== "ACTIVE"
  };
}

export function buildDailyCostAnalysis(input: AnalysisInput) {
  if (!input.purchaseDate) return { reason: "missingPurchaseDate" as const, status: input.status };
  const end = analysisEndDate(input);
  if (!end) {
    return {
      reason: "missingEndDate" as const,
      status: input.status,
      missingDateLabel: lifecycleDateLabels[input.status] ?? "结束日期"
    };
  }
  if ((signedDaysBetween(input.purchaseDate, end) ?? 0) < 0) return { reason: "invalidDate" as const, status: input.status };
  const totalCost = input.totalCost;
  if (totalCost < 0) return { reason: "recoveredCost" as const, status: input.status };
  if (totalCost === 0) return { reason: "missingCost" as const, status: input.status };

  const heldDays = inclusiveDays(input.purchaseDate, end);
  const currentDailyCost = totalCost / heldDays;
  const targetDailyCost = input.targetDailyCost && input.targetDailyCost > 0 ? input.targetDailyCost : null;
  const progressInfo = buildTargetProgress({ ...input, totalCost });
  const targetDays = progressInfo?.targetDays ?? null;
  const progress = progressInfo?.percentage ?? null;
  const remainingDays = progressInfo?.remainingDays ?? null;
  const achieved = targetDailyCost ? currentDailyCost <= targetDailyCost : false;
  const targetDate = targetDays ? new Date(new Date(input.purchaseDate).setHours(0, 0, 0, 0) + (targetDays - 1) * DAY) : null;

  return {
    reason: null,
    status: input.status,
    heldDays,
    currentDailyCost,
    targetDailyCost,
    targetDays,
    progress,
    remainingDays,
    achieved,
    ended: input.status !== "ACTIVE",
    endedLabel: statusLabel[input.status] ?? "已结束",
    targetDate,
    chartData: buildDailyCostChartData(input.purchaseDate, heldDays, totalCost, targetDailyCost)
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
