import { heldDays } from "@/lib/date";
import type { Game, GameMediaFormat, GameMetrics } from "@/lib/types";

/**
 * 实体载体（卡带 / 光盘）支持卖出回血
 */
export function isPhysicalMedia(mediaFormat?: GameMediaFormat | string | null) {
  return mediaFormat === "Cartridge" || mediaFormat === "Disc";
}

/**
 * 游戏总投入 = 本体购买价 + 已计入成本的 DLC / 追加内容
 */
export function gameTotalInvested(input: {
  price: number;
  addOns?: { amount: number; includeInCost: boolean }[];
}) {
  const addOnCost = (input.addOns ?? []).filter((item) => item.includeInCost).reduce((sum, item) => sum + item.amount, 0);
  return input.price + addOnCost;
}

/**
 * 真实成本 = 总投入 - 卖出价格（仅实体版且已卖出时生效）
 */
export function gameRealCost(input: {
  totalInvested: number;
  mediaFormat?: GameMediaFormat | string | null;
  status?: string | null;
  soldPrice?: number | null;
}) {
  if (!isPhysicalMedia(input.mediaFormat)) return input.totalInvested;
  if (input.status !== "SOLD") return input.totalInvested;
  return input.totalInvested - (input.soldPrice ?? 0);
}

/**
 * 回血金额 = 卖出价格（仅实体版且已卖出）
 */
export function gameRecoveryAmount(input: {
  mediaFormat?: GameMediaFormat | string | null;
  status?: string | null;
  soldPrice?: number | null;
}) {
  if (!isPhysicalMedia(input.mediaFormat)) return 0;
  if (input.status !== "SOLD") return 0;
  return input.soldPrice ?? 0;
}

/**
 * 计算游戏成本指标：总投入、真实成本、日均成本、每小时成本、持有天数
 */
export function calculateGameMetrics(game: Game): GameMetrics {
  const addOns = game.addOns ?? [];
  const addOnTotal = addOns.reduce((sum, item) => sum + item.amount, 0);
  const addOnCost = addOns.filter((item) => item.includeInCost).reduce((sum, item) => sum + item.amount, 0);
  const totalInvested = gameTotalInvested({ price: game.price, addOns });
  const isSold = game.status === "SOLD";
  const realCost = gameRealCost({
    totalInvested,
    mediaFormat: game.mediaFormat,
    status: game.status,
    soldPrice: game.soldPrice
  });

  // 持有天数：复用 heldDays 语义，至少 1 天
  // 已卖出时按卖出日期计算，否则按今天计算
  const endDate = isSold && game.soldDate ? game.soldDate : new Date();
  const days = heldDays(game.purchaseDate, endDate);

  // 日均成本：基于真实成本（已卖出）或总投入
  const dailyBasis = isSold ? realCost : totalInvested;
  const dailyCost = dailyBasis / days;

  // 每小时成本：基于真实成本（已卖出）或总投入
  const playtimeHours = (game.playtimeMinutes ?? 0) / 60;
  let hourlyCost: number | null = null;
  if (playtimeHours > 0) {
    const hourlyBasis = isSold ? realCost : totalInvested;
    hourlyCost = hourlyBasis / playtimeHours;
  }

  return {
    totalInvested,
    addOnCost,
    addOnTotal,
    realCost,
    heldDays: days,
    dailyCost,
    hourlyCost,
    playtimeHours,
    isPhysical: isPhysicalMedia(game.mediaFormat),
    isSold
  };
}

/**
 * 格式化游玩时长（分钟 -> 文本）
 */
export function formatPlaytime(minutes?: number | null) {
  if (!minutes || minutes <= 0) return "暂无游玩时长";
  const hours = minutes / 60;
  if (hours < 1) return `${minutes} 分钟`;
  if (hours < 100) return `${hours.toFixed(1)} 小时`;
  return `${Math.round(hours)} 小时`;
}
