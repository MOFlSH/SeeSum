import { signedDaysBetween } from "@/lib/date";
import { addOnRefundedAmount } from "@/lib/games/cost";
import { prisma } from "@/lib/prisma";
import { createAddOnSchema, updateAddOnSchema } from "@/lib/games/schemas";
import { gameError } from "@/lib/games/errors";
import type { GameDatabase } from "@/lib/games/database";
import { toGameAddOnDTO, type MapperAddOn } from "@/lib/games/mappers";
import type { GameAddOnDTO } from "@/lib/games/types";

type AddOnDatabase = Pick<GameDatabase, "game" | "gameOwnership" | "gameAddOn">;
type AddOnInput = ReturnType<typeof createAddOnSchema.parse>;

function writeData(input: AddOnInput) {
  return {
    name: input.name,
    type: input.type ?? null,
    acquisitionType: input.acquisitionType ?? null,
    parentAddOnId: input.parentAddOnId ?? null,
    accessStatus: input.accessStatus ?? null,
    accessExpiresAt: input.accessExpiresAt ? new Date(input.accessExpiresAt) : null,
    originalAmount: input.originalAmount ?? null,
    originalCurrency: input.originalCurrency ?? null,
    paidAmountCny: input.paidAmountCny,
    purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : null,
    purchaseChannel: input.purchaseChannel ?? null,
    orderNumber: input.orderNumber ?? null,
    includeInCost: input.includeInCost,
    description: input.description ?? null,
    attachment: input.attachment ?? null
  };
}

async function assertParentChain(db: AddOnDatabase, gameId: string, ownershipId: string) {
  const game = await db.game.findFirst({ where: { id: gameId, deletedAt: null }, select: { id: true } });
  if (!game) throw gameError("GAME_NOT_FOUND");
  const ownership = await db.gameOwnership.findFirst({
    where: { id: ownershipId, gameId, deletedAt: null }, select: { id: true }
  });
  if (!ownership) throw gameError("OWNERSHIP_NOT_FOUND");
}

async function readAddOn(db: AddOnDatabase, id: string): Promise<GameAddOnDTO> {
  const row = await db.gameAddOn.findUnique({ where: { id }, include: { refunds: { where: { deletedAt: null }, orderBy: { refundedAt: "desc" } } } });
  if (!row) throw gameError("ADD_ON_NOT_FOUND");
  return toGameAddOnDTO(row as MapperAddOn);
}

async function validateSeasonPass(db: AddOnDatabase, input: AddOnInput, ownershipId: string, selfId?: string, legacyUnlinked = false) {
  if (input.parentAddOnId) {
    if (input.acquisitionType !== "PASS_INCLUDED" || input.parentAddOnId === selfId) throw gameError("INVALID_INPUT", "季票包含的内容才能关联其他季票，且不能关联自身");
    const parent = await db.gameAddOn.findFirst({ where: { id: input.parentAddOnId, ownershipId, type: "SeasonPass", deletedAt: null } });
    if (!parent || parent.acquisitionType === "PASS_INCLUDED") throw gameError("INVALID_INPUT", "请选择同一持有版本下的有效季票");
  } else if (input.acquisitionType === "PASS_INCLUDED" && !legacyUnlinked) {
    throw gameError("INVALID_INPUT", "请选择内容所属的季票");
  }
}

export interface GameAddOnService {
  create(gameId: string, ownershipId: string, input: unknown): Promise<GameAddOnDTO>;
  update(gameId: string, ownershipId: string, addOnId: string, input: unknown): Promise<GameAddOnDTO>;
  softDelete(gameId: string, ownershipId: string, addOnId: string): Promise<GameAddOnDTO>;
  restore(gameId: string, ownershipId: string, addOnId: string): Promise<GameAddOnDTO>;
}

export function createGameAddOnService(db: GameDatabase): GameAddOnService {
  return {
    async create(gameId, ownershipId, input) {
      const parsed = createAddOnSchema.parse(input);
      return db.$transaction(async (tx) => {
        await assertParentChain(tx, gameId, ownershipId);
        await validateSeasonPass(tx, parsed, ownershipId);
        const created = await tx.gameAddOn.create({ data: { ownershipId, ...writeData(parsed) } });
        return toGameAddOnDTO(created as MapperAddOn);
      });
    },

    async update(gameId, ownershipId, addOnId, input) {
      const patch = updateAddOnSchema.parse(input);
      return db.$transaction(async (tx) => {
        await assertParentChain(tx, gameId, ownershipId);
        const existing = await tx.gameAddOn.findFirst({ where: { id: addOnId, ownershipId, deletedAt: null }, include: { refunds: { where: { deletedAt: null } } } });
        if (!existing) throw gameError("ADD_ON_NOT_FOUND");
        const targetOwnershipId = patch.targetOwnershipId ?? ownershipId;
        if (targetOwnershipId !== ownershipId) await assertParentChain(tx, gameId, targetOwnershipId);
        // 校验合并后的最终记录，防止 PATCH 绕过获得方式及原币配对规则。
        const parsed = createAddOnSchema.parse({ ...existing, ...patch });
        await validateSeasonPass(tx, parsed, targetOwnershipId, addOnId, existing.acquisitionType === "PASS_INCLUDED" && !existing.parentAddOnId && parsed.acquisitionType === "PASS_INCLUDED" && !parsed.parentAddOnId && targetOwnershipId === ownershipId);
        const refunded = addOnRefundedAmount(existing);
        if (Math.round(parsed.paidAmountCny * 100) < Math.round(refunded * 100)) throw gameError("INVALID_INPUT", "实际支付金额不能低于已记录的退款金额");
        if (parsed.purchaseDate && existing.refunds.some((item) => (signedDaysBetween(parsed.purchaseDate!, item.refundedAt) ?? 0) < 0)) throw gameError("INVALID_INPUT", "获得日期不能晚于已记录的退款日期");
        const children = await tx.gameAddOn.count({ where: { parentAddOnId: addOnId, deletedAt: null } });
        if (children && (parsed.type !== "SeasonPass" || parsed.acquisitionType === "PASS_INCLUDED")) throw gameError("INVALID_INPUT", "该季票仍有关联内容，请先解除关联后再更改类型");
        const result = await tx.gameAddOn.updateMany({
          where: { id: addOnId, ownershipId, deletedAt: null },
          data: { ...writeData(parsed), ownershipId: targetOwnershipId }
        });
        if (result.count !== 1) throw gameError("ADD_ON_NOT_FOUND");
        if (targetOwnershipId !== ownershipId) {
          await tx.gameAddOn.updateMany({ where: { parentAddOnId: addOnId, ownershipId }, data: { ownershipId: targetOwnershipId } });
        }
        return readAddOn(tx, addOnId);
      });
    },

    async softDelete(gameId, ownershipId, addOnId) {
      return db.$transaction(async (tx) => {
        await assertParentChain(tx, gameId, ownershipId);
        if (await tx.gameAddOn.count({ where: { parentAddOnId: addOnId, deletedAt: null } })) throw gameError("INVALID_INPUT", "该季票仍有关联内容，请先解除关联或移除子内容");
        const result = await tx.gameAddOn.updateMany({
          where: { id: addOnId, ownershipId, deletedAt: null }, data: { deletedAt: new Date() }
        });
        if (result.count !== 1) throw gameError("ADD_ON_NOT_FOUND");
        return readAddOn(tx, addOnId);
      });
    },

    async restore(gameId, ownershipId, addOnId) {
      return db.$transaction(async (tx) => {
        await assertParentChain(tx, gameId, ownershipId);
        const existing = await tx.gameAddOn.findFirst({ where: { id: addOnId, ownershipId, deletedAt: { not: null } } });
        if (!existing) throw gameError("ADD_ON_NOT_FOUND");
        await validateSeasonPass(tx, createAddOnSchema.parse(existing), ownershipId, addOnId, existing.acquisitionType === "PASS_INCLUDED" && !existing.parentAddOnId);
        const result = await tx.gameAddOn.updateMany({
          where: { id: addOnId, ownershipId, deletedAt: { not: null } }, data: { deletedAt: null }
        });
        if (result.count !== 1) throw gameError("ADD_ON_NOT_FOUND");
        return readAddOn(tx, addOnId);
      });
    }
  };
}

export const gameAddOnService: GameAddOnService = createGameAddOnService(prisma);
