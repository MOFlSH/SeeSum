import { prisma } from "@/lib/prisma";
import {
  createOwnershipSchema,
  sellOwnershipSchema,
  updateOwnershipSchema,
  validateOwnershipAction,
  type OwnershipAction
} from "@/lib/games/schemas";
import { gameError } from "@/lib/games/errors";
import { isPlatformMediaCombinationValid, isReservedPlatformValue, samePlatform } from "@/lib/games/platforms";
import type { GameDatabase } from "@/lib/games/database";
import {
  toGameOwnershipDTO,
  type MapperAddOn,
  type MapperOwnership
} from "@/lib/games/mappers";
import type { GameOwnershipDTO } from "@/lib/games/types";

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface GameOwnershipService {
  create(gameId: string, input: unknown): Promise<GameOwnershipDTO>;
  update(gameId: string, ownershipId: string, input: unknown): Promise<GameOwnershipDTO>;
  sell(gameId: string, ownershipId: string, input: unknown): Promise<GameOwnershipDTO>;
  returnBorrowed(gameId: string, ownershipId: string): Promise<GameOwnershipDTO>;
  endSubscriptionAccess(gameId: string, ownershipId: string): Promise<GameOwnershipDTO>;
  softDelete(gameId: string, ownershipId: string): Promise<GameOwnershipDTO>;
  restore(gameId: string, ownershipId: string): Promise<GameOwnershipDTO>;
}

type OwnershipReader = {
  gameOwnership: {
    findUnique: (args: { where: { id: string }; include?: import("@prisma/client").Prisma.GameOwnershipInclude }) => Promise<
      (MapperOwnership & { addOns?: MapperAddOn[] }) | null
    >;
  };
};

async function readOwnershipDTO(db: OwnershipReader, ownershipId: string): Promise<GameOwnershipDTO> {
  const row = await db.gameOwnership.findUnique({
    where: { id: ownershipId },
    include: { addOns: { include: { refunds: { where: { deletedAt: null } } } } }
  });
  if (!row) throw gameError("OWNERSHIP_NOT_FOUND");
  return toGameOwnershipDTO(row, row.addOns ?? []);
}

export function createGameOwnershipService(db: GameDatabase): GameOwnershipService {
  return {
    async create(gameId: string, input: unknown): Promise<GameOwnershipDTO> {
      const parsed = createOwnershipSchema.parse(input);
      const game = await db.game.findFirst({ where: { id: gameId, deletedAt: null } });
      if (!game) throw gameError("GAME_NOT_FOUND");

      const created = await db.gameOwnership.create({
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
          purchaseDate: toDate(parsed.purchaseDate)
        }
      });
      return toGameOwnershipDTO(created as unknown as MapperOwnership, []);
    },

    async update(gameId: string, ownershipId: string, input: unknown): Promise<GameOwnershipDTO> {
      const parsed = updateOwnershipSchema.parse(input);
      const existing = await db.gameOwnership.findFirst({
        where: { id: ownershipId, gameId, deletedAt: null }
      });
      if (!existing) throw gameError("OWNERSHIP_NOT_FOUND");

      // PATCH 必须结合原记录校验最终组合：历史组合未改变时允许编辑其他字段。
      const nextPlatform = parsed.platform ?? existing.platform;
      const nextMediaFormat = parsed.mediaFormat ?? existing.mediaFormat;
      const combinationChanged =
        !samePlatform(nextPlatform, existing.platform) || nextMediaFormat !== existing.mediaFormat;
      if (
        isReservedPlatformValue(nextPlatform) &&
        (parsed.platform !== undefined || combinationChanged)
      ) {
        throw gameError("INVALID_INPUT", "平台不能使用内部筛选标识");
      }
      if (
        combinationChanged &&
        !isPlatformMediaCombinationValid({
          platform: nextPlatform,
          mediaFormat: nextMediaFormat
        })
      ) {
        throw gameError("INVALID_INPUT", "该载体与所选平台不兼容");
      }

      const data: Record<string, unknown> = {};
      if (parsed.editionName !== undefined) data.editionName = parsed.editionName;
      // 同一平台的别名 / 大小写 / 空格写法不主动改写原始保存值。
      if (parsed.platform !== undefined && !samePlatform(parsed.platform, existing.platform)) {
        data.platform = parsed.platform;
      }
      if (parsed.region !== undefined) data.region = parsed.region;
      if (parsed.mediaFormat !== undefined) data.mediaFormat = parsed.mediaFormat;
      if (parsed.acquisitionType !== undefined) data.acquisitionType = parsed.acquisitionType;
      if (parsed.store !== undefined) data.store = parsed.store;
      if (parsed.purchaseChannel !== undefined) data.purchaseChannel = parsed.purchaseChannel;
      if (parsed.orderNumber !== undefined) data.orderNumber = parsed.orderNumber;
      if (parsed.originalPrice !== undefined) data.originalPrice = parsed.originalPrice;
      if (parsed.originalCurrency !== undefined) data.originalCurrency = parsed.originalCurrency;
      if (parsed.paidAmountCny !== undefined) data.paidAmountCny = parsed.paidAmountCny;
      if (parsed.purchaseDate !== undefined) data.purchaseDate = toDate(parsed.purchaseDate);

      await db.gameOwnership.update({ where: { id: ownershipId }, data });
      return readOwnershipDTO(db, ownershipId);
    },

    async sell(gameId: string, ownershipId: string, input: unknown): Promise<GameOwnershipDTO> {
      const parsed = sellOwnershipSchema.parse(input);
      return db.$transaction(async (tx) => {
        const ownership = await tx.gameOwnership.findFirst({
          where: { id: ownershipId, gameId, deletedAt: null }
        });
        if (!ownership) throw gameError("OWNERSHIP_NOT_FOUND");

        const check = validateOwnershipAction(ownership, "sell");
        if (!check.ok) throw gameError(check.code as "OWNERSHIP_NOT_SELLABLE");

        const soldDate = toDate(parsed.soldDate);
        if (
          soldDate &&
          ownership.purchaseDate &&
          new Date(soldDate).getTime() < new Date(ownership.purchaseDate).getTime()
        ) {
          throw gameError("INVALID_INPUT", "卖出日期不得早于购入日期");
        }

        const result = await tx.gameOwnership.updateMany({
          where: { id: ownershipId, gameId, ownershipStatus: "ACTIVE", deletedAt: null },
          data: {
            ownershipStatus: "SOLD",
            soldDate,
            soldOriginalPrice: parsed.soldOriginalPrice ?? null,
            soldOriginalCurrency: parsed.soldOriginalCurrency ?? null,
            soldAmountCny: parsed.soldAmountCny ?? null,
            soldChannel: parsed.soldChannel ?? null
          }
        });
        if (result.count !== 1) throw gameError("OWNERSHIP_STATE_CONFLICT");
        return readOwnershipDTO(tx, ownershipId);
      });
    },

    async returnBorrowed(gameId: string, ownershipId: string): Promise<GameOwnershipDTO> {
      return db.$transaction(async (tx) => {
        const ownership = await tx.gameOwnership.findFirst({
          where: { id: ownershipId, gameId, deletedAt: null }
        });
        if (!ownership) throw gameError("OWNERSHIP_NOT_FOUND");

        const check = validateOwnershipAction(ownership, "return");
        if (!check.ok) throw gameError(check.code as "OWNERSHIP_NOT_RETURNABLE");

        const result = await tx.gameOwnership.updateMany({
          where: { id: ownershipId, gameId, ownershipStatus: "ACTIVE", deletedAt: null },
          data: { ownershipStatus: "RETURNED" }
        });
        if (result.count !== 1) throw gameError("OWNERSHIP_STATE_CONFLICT");
        return readOwnershipDTO(tx, ownershipId);
      });
    },

    async endSubscriptionAccess(gameId: string, ownershipId: string): Promise<GameOwnershipDTO> {
      return db.$transaction(async (tx) => {
        const ownership = await tx.gameOwnership.findFirst({
          where: { id: ownershipId, gameId, deletedAt: null }
        });
        if (!ownership) throw gameError("OWNERSHIP_NOT_FOUND");

        const check = validateOwnershipAction(ownership, "end_access");
        if (!check.ok) throw gameError(check.code as "OWNERSHIP_ACCESS_NOT_ENDABLE");

        const result = await tx.gameOwnership.updateMany({
          where: { id: ownershipId, gameId, ownershipStatus: "ACTIVE", deletedAt: null },
          data: { ownershipStatus: "ACCESS_ENDED" }
        });
        if (result.count !== 1) throw gameError("OWNERSHIP_STATE_CONFLICT");
        return readOwnershipDTO(tx, ownershipId);
      });
    },

    async softDelete(gameId: string, ownershipId: string): Promise<GameOwnershipDTO> {
      const result = await db.gameOwnership.updateMany({
        where: { id: ownershipId, gameId, deletedAt: null },
        data: { deletedAt: new Date() }
      });
      if (result.count !== 1) throw gameError("OWNERSHIP_NOT_FOUND");
      return readOwnershipDTO(db, ownershipId);
    },

    async restore(gameId: string, ownershipId: string): Promise<GameOwnershipDTO> {
      const result = await db.gameOwnership.updateMany({
        where: { id: ownershipId, gameId, deletedAt: { not: null } },
        data: { deletedAt: null }
      });
      if (result.count !== 1) throw gameError("OWNERSHIP_NOT_FOUND");
      return readOwnershipDTO(db, ownershipId);
    }
  };
}

export const gameOwnershipService: GameOwnershipService = createGameOwnershipService(prisma);

export type { OwnershipAction };
