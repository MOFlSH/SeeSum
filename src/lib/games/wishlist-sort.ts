import type { GameDTO } from "@/lib/games/types";

const PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function currencyGroup(game: GameDTO) {
  const currency = game.wish?.targetCurrency?.trim().toUpperCase();
  return currency || "\uffff";
}

/**
 * Wishlist sorting stays in the original currency until an exchange-rate
 * policy exists. Missing target prices remain at the end of their currency group.
 */
export function sortWishlist(games: GameDTO[], sort: string): GameDTO[] {
  return games
    .map((game, index) => ({ game, index }))
    .sort((a, b) => {
      let result = 0;
      switch (sort) {
        case "priority":
          result = (PRIORITY_RANK[a.game.wish?.priority ?? "LOW"] ?? 2) - (PRIORITY_RANK[b.game.wish?.priority ?? "LOW"] ?? 2);
          break;
        case "target_price": {
          result = compareText(currencyGroup(a.game), currencyGroup(b.game));
          if (result === 0) {
            result = (a.game.wish?.targetPrice ?? Infinity) - (b.game.wish?.targetPrice ?? Infinity);
          }
          break;
        }
        case "wish_created":
          result = compareText(a.game.wish?.createdAt ?? "", b.game.wish?.createdAt ?? "");
          break;
        default:
          return a.index - b.index;
      }

      return result || a.index - b.index;
    })
    .map(({ game }) => game);
}
