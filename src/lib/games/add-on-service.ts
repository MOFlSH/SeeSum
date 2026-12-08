import { prisma } from "@/lib/prisma";
import { createAddOnSchema, updateAddOnSchema } from "@/lib/games/schemas";
import { gameError } from "@/lib/games/errors";
import type { GameDatabase } from "@/lib/games/database";
import { toGameAddOnDTO, type MapperAddOn } from "@/lib/games/mappers";
import type { GameAddOnDTO } from "@/lib/games/types";

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface GameAddOnService {
  create(gameId: string, ownershipId: string, input: unknown): Promise<GameAddOnDTO>;
  update(gameId: string, ownershipId: string, addOnId: string, input: unknown): Promise<GameAddOnDTO>;
  softDelete(gameId: string, ownershipId: string, addOnId: string): Promise<GameAddOnDTO>;
  restore(gameId: string, ownershipId: string, addOnId: string): Promise<GameAddOnDTO>;
}

export function createGameAddOnService(db: GameDatabase): GameAddOnService {
  /** 校验父链 Game -> GameOwnership，返回归属校验结果。 */
  async function assertParentChain(gameId: string, ownershipId: string) {
    const game = await db.game.findFirst({ where: { id: gameId, deletedAt: null } });
    if (!game) throw gameError("GAME_NOT_FOUND");
    const ownership = await db.gameOwnership.findFirst({
      where: { id: ownershipId, gameId, deletedAt: null }
    });
    if (!ownership) throw gameError("OWNERSHIP_NOT_FOUND");
  }

  async function readAddOn(addOnId: string): Promise<GameAddOnDTO> {
    const row = await db.gameAddOn.findUnique({ where: { id: addOnId } });
    if (!row) throw gameError("ADD_ON_NOT_FOUND");
    return toGameAddOnDTO(row as unknown as MapperAddOn);
  }

  return {
    async create(gameId: string, ownershipId: string, input: unknown): Promise<GameAddOnDTO> {
      const parsed = createAddOnSchema.parse(input);
      await assertParentChain(gameId, ownershipId);
      const created = await db.gameAddOn.create({
        data: {
          ownershipId,
          name: parsed.name,
          type: parsed.type ?? null,
          originalAmount: parsed.originalAmount ?? null,
          originalCurrency: parsed.originalCurrency ?? null,
          paidAmountCny: parsed.paidAmountCny,
          purchaseDate: toDate(parsed.purchaseDate),
          purchaseChannel: parsed.purchaseChannel ?? null,
          orderNumber: parsed.orderNumber ?? null,
          includeInCost: parsed.includeInCost,
          description: parsed.description ?? null,
          attachment: parsed.attachment ?? null
        }
      });
      return toGameAddOnDTO(created as unknown as MapperAddOn);
    },

    async update(
      gameId: string,
      ownershipId: string,
      addOnId: string,
      input: unknown
    ): Promise<GameAddOnDTO> {
      const parsed = updateAddOnSchema.parse(input);
      await assertParentChain(gameId, ownershipId);

      const existing = await db.gameAddOn.findFirst({
        where: { id: addOnId, ownershipId, deletedAt: null }
      });
      if (!existing) throw gameError("ADD_ON_NOT_FOUND");

      const data: Record<string, unknown> = {};
      if (parsed.name !== undefined) data.name = parsed.name;
      if (parsed.type !== undefined) data.type = parsed.type;
      if (parsed.originalAmount !== undefined) data.originalAmount = parsed.originalAmount;
      if (parsed.originalCurrency !== undefined) data.originalCurrency = parsed.originalCurrency;
      if (parsed.paidAmountCny !== undefined) data.paidAmountCny = parsed.paidAmountCny;
      if (parsed.purchaseDate !== undefined) data.purchaseDate = toDate(parsed.purchaseDate);
      if (parsed.purchaseChannel !== undefined) data.purchaseChannel = parsed.purchaseChannel;
      if (parsed.orderNumber !== undefined) data.orderNumber = parsed.orderNumber;
      if (parsed.includeInCost !== undefined) data.includeInCost = parsed.includeInCost;
      if (parsed.description !== undefined) data.description = parsed.description;
      if (parsed.attachment !== undefined) data.attachment = parsed.attachment;

      await db.gameAddOn.update({ where: { id: addOnId }, data });
      return readAddOn(addOnId);
    },

    async softDelete(gameId: string, ownershipId: string, addOnId: string): Promise<GameAddOnDTO> {
      await assertParentChain(gameId, ownershipId);
      const result = await db.gameAddOn.updateMany({
        where: { id: addOnId, ownershipId, deletedAt: null },
        data: { deletedAt: new Date() }
      });
      if (result.count !== 1) throw gameError("ADD_ON_NOT_FOUND");
      return readAddOn(addOnId);
    },

    async restore(gameId: string, ownershipId: string, addOnId: string): Promise<GameAddOnDTO> {
      await assertParentChain(gameId, ownershipId);
      const result = await db.gameAddOn.updateMany({
        where: { id: addOnId, ownershipId, deletedAt: { not: null } },
        data: { deletedAt: null }
      });
      if (result.count !== 1) throw gameError("ADD_ON_NOT_FOUND");
      return readAddOn(addOnId);
    }
  };
}

export const gameAddOnService: GameAddOnService = createGameAddOnService(prisma);
