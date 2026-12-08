import type { GameAcquisitionType, GameOwnershipStatus } from "@/lib/games/types";

export type OwnershipCostInput = {
  acquisitionType: GameAcquisitionType;
  ownershipStatus: GameOwnershipStatus;
  paidAmountCny: number | null;
  soldAmountCny: number | null;
  purchaseDate: Date | string | null;
  createdAt: string;
  deletedAt?: Date | string | null;
  addOns: Array<{ paidAmountCny: number; includeInCost: boolean; deletedAt?: Date | string | null }>;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const dateValue = (value: Date | string | null) =>
  value ? new Date(value).getTime() : Number.MAX_SAFE_INTEGER;

/**
 * 单个持有版本的投入与回收：
 * 版本投入 = paidAmountCny + Σ(includeInCost=true 且未删除的追加消费)
 * 回收仅在 SOLD 状态计入 soldAmountCny；真实成本允许为负数（卖出价高于投入）。
 */
export function ownershipCost(input: OwnershipCostInput) {
  const addOnInvested = input.addOns
    .filter((item) => !item.deletedAt && item.includeInCost)
    .reduce((sum, item) => sum + item.paidAmountCny, 0);
  const invested = round2((input.paidAmountCny ?? 0) + addOnInvested);
  const recovered = input.ownershipStatus === "SOLD" ? round2(input.soldAmountCny ?? 0) : 0;
  return { invested, recovered, realCost: round2(invested - recovered), addOnInvested };
}

/**
 * 游戏档案级投入聚合：仅统计未软删除的持有版本。
 */
export function gameCost(ownerships: OwnershipCostInput[]) {
  const invested = round2(
    ownerships
      .filter((item) => !item.deletedAt)
      .reduce((sum, item) => sum + ownershipCost(item).invested, 0)
  );
  const recovered = round2(
    ownerships
      .filter((item) => !item.deletedAt)
      .reduce((sum, item) => sum + ownershipCost(item).recovered, 0)
  );
  return { invested, recovered, realCost: round2(invested - recovered) };
}

/**
 * 中位数；空数组返回 null。结果四舍五入到分。
 */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return round2((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * 重复购买投入：同一游戏按购买日期（无日期按 createdAt）保留最早一条付费版本，
 * 其余付费版本的本体 paidAmountCny 合计。追加消费不计入该指标。
 */
export function duplicatePurchaseCost(ownerships: OwnershipCostInput[]) {
  const paid = ownerships
    .filter((item) => !item.deletedAt && item.acquisitionType === "PURCHASED")
    .sort(
      (a, b) =>
        dateValue(a.purchaseDate) - dateValue(b.purchaseDate) ||
        a.createdAt.localeCompare(b.createdAt)
    );
  return round2(paid.slice(1).reduce((sum, item) => sum + (item.paidAmountCny ?? 0), 0));
}
