import type { GameDTO } from "./types";

/** 对筛选后的完整集合计算摘要，分页和视图切换不改变统计范围。 */
export function summarizeGameList(games: readonly GameDTO[], year = new Date().getUTCFullYear()) {
  const summary = { currentCollection: 0, currentInvested: 0, realCost: 0, yearSpend: 0, playing: 0, finished: 0, backlog: 0 };
  const inYear = (date: string | null) => date?.startsWith(String(year));
  for (const game of games) {
    if (game.summary.activeOwnershipCount > 0) summary.currentCollection++;
    summary.currentInvested += game.summary.currentInvested;
    summary.realCost += game.summary.realCost;
    if (game.playStatus === "PLAYING") summary.playing++;
    if (game.playStatus === "FINISHED" || game.playStatus === "COMPLETED") summary.finished++;
    if (game.playStatus === "BACKLOG") summary.backlog++;
    for (const ownership of game.ownerships) {
      if (ownership.deletedAt) continue;
      if (inYear(ownership.purchaseDate)) summary.yearSpend += ownership.paidAmountCny ?? 0;
      if (ownership.ownershipStatus === "SOLD" && inYear(ownership.soldDate)) summary.yearSpend -= ownership.soldAmountCny ?? 0;
      for (const addOn of ownership.addOns) {
        if (!addOn.deletedAt && addOn.includeInCost && inYear(addOn.purchaseDate)) summary.yearSpend += addOn.paidAmountCny;
      }
    }
  }
  return summary;
}

export type GameListPage = {
  items: GameDTO[];
  total: number;
  page: number;
  pageSize: number;
  summary: ReturnType<typeof summarizeGameList>;
};
