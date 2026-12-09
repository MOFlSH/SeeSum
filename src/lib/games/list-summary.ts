import type { GameDTO } from "./types";

/**
 * 对筛选后的完整集合计算摘要，分页和视图切换不改变统计范围。
 * 存在 rangeSummary 时（分类/平台等版本范围条件），金额、收藏数与年度支出
 * 都只使用该范围内的持有版本，避免主机视图混入 PC 版本金额。
 */
export function summarizeGameList(games: readonly GameDTO[], year = new Date().getUTCFullYear()) {
  const summary = { currentCollection: 0, currentInvested: 0, realCost: 0, yearSpend: 0, playing: 0, finished: 0, backlog: 0 };
  const inYear = (date: string | null) => date?.startsWith(String(year));
  for (const game of games) {
    const scoped = game.rangeSummary ?? game.summary;
    const scopedIds = game.rangeSummary ? new Set(game.rangeSummary.ownershipIds) : null;
    if (scoped.activeOwnershipCount > 0) summary.currentCollection++;
    summary.currentInvested += scoped.currentInvested;
    summary.realCost += scoped.realCost;
    if (game.playStatus === "PLAYING") summary.playing++;
    if (game.playStatus === "FINISHED" || game.playStatus === "COMPLETED") summary.finished++;
    if (game.playStatus === "BACKLOG") summary.backlog++;
    for (const ownership of game.ownerships) {
      if (ownership.deletedAt) continue;
      if (scopedIds && !scopedIds.has(ownership.id)) continue;
      if (inYear(ownership.purchaseDate)) summary.yearSpend += ownership.paidAmountCny ?? 0;
      if (ownership.ownershipStatus === "SOLD" && inYear(ownership.soldDate)) summary.yearSpend -= ownership.soldAmountCny ?? 0;
      for (const addOn of ownership.addOns) {
        if (addOn.deletedAt || !addOn.includeInCost) continue;
        if (inYear(addOn.purchaseDate)) summary.yearSpend += addOn.paidAmountCny;
        for (const refund of addOn.refunds ?? []) {
          if (!refund.deletedAt && inYear(refund.refundedAt)) summary.yearSpend -= refund.amountCny;
        }
      }
    }
  }
  for (const key of ["currentInvested", "realCost", "yearSpend"] as const) summary[key] = Math.round(summary[key] * 100) / 100;
  return summary;
}

export type GameListPage = {
  items: GameDTO[];
  total: number;
  page: number;
  pageSize: number;
  summary: ReturnType<typeof summarizeGameList>;
};
