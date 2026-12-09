import type { PrismaClient } from "@prisma/client";

/**
 * 游戏领域服务使用的窄 Prisma 客户端类型。
 * 服务工厂接收该类型而非完整 PrismaClient，便于事务测试与职责约束；
 * 领域代码只能访问游戏相关模型，不能绕道操作资产等其他业务域。
 */
export type GameDatabase = Pick<
  PrismaClient,
  "game" | "gameOwnership" | "gameWish" | "gameAddOn" | "gameAddOnRefund" | "gameExternalLink" | "$transaction"
>;
