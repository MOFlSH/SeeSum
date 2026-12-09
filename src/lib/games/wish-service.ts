import { prisma } from "@/lib/prisma";
import { createOwnershipSchema, createWishSchema, updateWishSchema } from "@/lib/games/schemas";
import { gameError } from "@/lib/games/errors";
import { samePlatform } from "@/lib/games/platforms";
import type { GameDatabase } from "@/lib/games/database";
import {
  toGameDTO,
  toGameOwnershipDTO,
  toGameWishDTO,
  type MapperAddOn,
  type MapperGame,
  type MapperOwnership,
  type MapperWish
} from "@/lib/games/mappers";
import type { GameDTO, GameOwnershipDTO, GameWishDTO } from "@/lib/games/types";

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface GameWishService {
  upsert(gameId: string, input: unknown): Promise<GameWishDTO>;
  remove(gameId: string): Promise<boolean>;
  acquire(gameId: string, ownershipInput: unknown): Promise<{ game: GameDTO; ownership: GameOwnershipDTO }>;
}

export function createGameWishService(db: GameDatabase): GameWishService {
  return {
    async upsert(gameId: string, input: unknown): Promise<GameWishDTO> {
      const parsed = createWishSchema.parse(input);
      const game = await db.game.findFirst({ where: { id: gameId, deletedAt: null } });
      if (!game) throw gameError("GAME_NOT_FOUND");

      const existing = await db.gameWish.findUnique({ where: { gameId } });
      const updateData: Record<string, unknown> = {};
      if (parsed.desiredPlatform !== undefined) {
        // 只编辑其他字段时保留历史写法；同一平台不主动改写成规范值。
        if (!existing || !samePlatform(parsed.desiredPlatform, existing.desiredPlatform)) {
          updateData.desiredPlatform = parsed.desiredPlatform;
        }
      }
      if (parsed.priority !== undefined) updateData.priority = parsed.priority;
      if (parsed.targetPrice !== undefined) updateData.targetPrice = parsed.targetPrice;
      if (parsed.targetCurrency !== undefined) updateData.targetCurrency = parsed.targetCurrency;
      if (parsed.notes !== undefined) updateData.notes = parsed.notes;

      await db.gameWish.upsert({
        where: { gameId },
        create: {
          gameId,
          desiredPlatform: parsed.desiredPlatform ?? null,
          priority: parsed.priority,
          targetPrice: parsed.targetPrice ?? null,
          targetCurrency: parsed.targetCurrency ?? null,
          notes: parsed.notes ?? null
        },
        update: updateData
      });

      const wish = await db.gameWish.findUniqueOrThrow({ where: { gameId } });
      return toGameWishDTO(wish as unknown as MapperWish);
    },

    async remove(gameId: string): Promise<boolean> {
      const result = await db.gameWish.deleteMany({ where: { gameId } });
      return result.count > 0;
    },

    async acquire(
      gameId: string,
      ownershipInput: unknown
    ): Promise<{ game: GameDTO; ownership: GameOwnershipDTO }> {
      const parsed = createOwnershipSchema.parse(ownershipInput);
      return db.$transaction(async (tx) => {
        const game = await tx.game.findFirst({ where: { id: gameId, deletedAt: null } });
        if (!game) throw gameError("GAME_NOT_FOUND");

        const wish = await tx.gameWish.findUnique({ where: { gameId } });

        const ownership = await tx.gameOwnership.create({
          data: {
            gameId,
            editionName: parsed.editionName ?? null,
            platform: parsed.platform,
            region: parsed.region ?? null,
            mediaFormat: parsed.mediaFormat,
            acquisitionType: parsed.acquisitionType,
            store: parsed.store ?? null,
            purchaseChannel: parsed.purchaseChannel ?? null,
            orderNumber: parsed.orderNumber ?? null,
            originalPrice: parsed.originalPrice ?? null,
            originalCurrency: parsed.originalCurrency ?? null,
            paidAmountCny: parsed.paidAmountCny ?? 0,
            purchaseDate: toDate(parsed.purchaseDate),
            wishTargetPriceSnapshot: wish?.targetPrice ?? null,
            wishTargetCurrencySnapshot: wish?.targetCurrency ?? null
          }
        });

        if (wish) {
          await tx.gameWish.delete({ where: { id: wish.id } });
        }

        const gameAfter = await tx.game.findUniqueOrThrow({
          where: { id: gameId },
          include: {
            ownerships: { include: { addOns: { include: { refunds: { where: { deletedAt: null } } } } } },
            wish: true,
            externalLinks: true
          }
        });
        const ownershipAfter = await tx.gameOwnership.findUniqueOrThrow({
          where: { id: ownership.id },
          include: { addOns: { include: { refunds: { where: { deletedAt: null } } } } }
        });

        return {
          game: toGameDTO(
            gameAfter as unknown as MapperGame,
            (gameAfter as { ownerships: MapperOwnership[] }).ownerships,
            (gameAfter as { wish: MapperWish | null }).wish,
            []
          ),
          ownership: toGameOwnershipDTO(
            ownershipAfter as unknown as MapperOwnership,
            (ownershipAfter as { addOns: MapperAddOn[] }).addOns
          )
        };
      });
    }
  };
}

export const gameWishService: GameWishService = createGameWishService(prisma);
