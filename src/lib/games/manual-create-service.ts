import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createGameSchema, createOwnershipSchema, createWishSchema } from "@/lib/games/schemas";
import type { GameDatabase } from "@/lib/games/database";
import { effectiveSortTitle } from "@/lib/games/catalog-service";
import { toGameDTO } from "@/lib/games/mappers";
import type { GameDTO } from "@/lib/games/types";

const COMPLETE_GAME_INCLUDE = {
  ownerships: { where: { deletedAt: null }, include: { addOns: { include: { refunds: { where: { deletedAt: null } } } } } },
  wish: true,
  externalLinks: true
} as const satisfies Prisma.GameInclude;

type CompleteGame = Prisma.GameGetPayload<{ include: typeof COMPLETE_GAME_INCLUDE }>;

export type ManualCreateGameInput = {
  catalog: unknown;
  destination: "ownership" | "wishlist";
  ownership?: unknown;
  wish?: unknown;
};

export interface ManualCreateGameService {
  create(input: ManualCreateGameInput): Promise<GameDTO>;
}

export function createManualCreateGameService(db: GameDatabase): ManualCreateGameService {
  return {
    async create(input) {
      const catalog = createGameSchema.parse(input.catalog);
      const ownership = input.destination === "ownership"
        ? createOwnershipSchema.parse(input.ownership)
        : null;
      const wish = input.destination === "wishlist"
        ? createWishSchema.parse(input.wish)
        : null;

      return db.$transaction(async (tx) => {
        const game = await tx.game.create({
          data: {
            title: catalog.title,
            originalTitle: catalog.originalTitle ?? null,
            sortTitle: effectiveSortTitle(catalog.sortTitle, catalog.title),
            description: catalog.description ?? null,
            coverImage: catalog.coverImage ?? null,
            heroImage: catalog.heroImage ?? null,
            externalCoverUrl: catalog.externalCoverUrl ?? null,
            imageSyncedAt: catalog.imageSyncedAt ? new Date(catalog.imageSyncedAt) : null,
            developer: catalog.developer ?? null,
            publisher: catalog.publisher ?? null,
            releaseDate: catalog.releaseDate ? new Date(catalog.releaseDate) : null,
            genres: catalog.genres ?? null,
            playStatus: catalog.playStatus,
            rating: catalog.rating ?? null,
            notes: catalog.notes ?? null
          },
          select: { id: true }
        });

        if (ownership) {
          await tx.gameOwnership.create({
            data: {
              gameId: game.id,
              editionName: ownership.editionName ?? null,
              platform: ownership.platform,
              region: ownership.region ?? null,
              mediaFormat: ownership.mediaFormat,
              acquisitionType: ownership.acquisitionType,
              ownershipStatus: "ACTIVE",
              store: ownership.store ?? null,
              purchaseChannel: ownership.purchaseChannel ?? null,
              orderNumber: ownership.orderNumber ?? null,
              originalPrice: ownership.originalPrice ?? null,
              originalCurrency: ownership.originalCurrency ?? null,
              paidAmountCny: ownership.paidAmountCny ?? null,
              purchaseDate: ownership.purchaseDate ? new Date(ownership.purchaseDate) : null
            }
          });
        } else if (wish) {
          await tx.gameWish.create({
            data: {
              gameId: game.id,
              desiredPlatform: wish.desiredPlatform ?? null,
              priority: wish.priority,
              targetPrice: wish.targetPrice ?? null,
              targetCurrency: wish.targetCurrency ?? null,
              notes: wish.notes ?? null
            }
          });
        }

        const complete: CompleteGame = await tx.game.findUniqueOrThrow({
          where: { id: game.id },
          include: COMPLETE_GAME_INCLUDE
        });
        return toGameDTO(
          complete,
          complete.ownerships,
          complete.wish,
          complete.externalLinks
        );
      });
    }
  };
}

export const manualCreateGameService = createManualCreateGameService(prisma);
