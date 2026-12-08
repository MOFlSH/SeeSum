import assert from "node:assert/strict";
import test from "node:test";
import { sortWishlist } from "./wishlist-sort";
import type { GameDTO } from "./types";

function game(id: string, targetPrice: number | null, targetCurrency: string | null): GameDTO {
  return {
    id,
    title: id,
    originalTitle: null,
    sortTitle: null,
    description: null,
    coverImage: null,
    heroImage: null,
    externalCoverUrl: null,
    imageSyncedAt: null,
    developer: null,
    publisher: null,
    releaseDate: null,
    genres: null,
    playStatus: "BACKLOG",
    rating: null,
    notes: null,
    ownerships: [],
    wish: {
      id: `wish-${id}`,
      gameId: id,
      desiredPlatform: null,
      priority: "MEDIUM",
      targetPrice,
      targetCurrency,
      notes: null,
      createdAt: `2026-01-01T00:00:0${id.slice(-1)}.000Z`,
      updatedAt: "2026-01-01T00:00:00.000Z"
    },
    externalLinks: [],
    summary: {
      activeOwnershipCount: 0,
      allOwnershipCount: 0,
      currentInvested: 0,
      totalInvested: 0,
      recovered: 0,
      realCost: 0,
      platforms: []
    },
    deletedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
}

test("target price sorting groups currencies before comparing original amounts", () => {
  const games = [
    game("usd-20", 20, "USD"),
    game("cny-300", 300, "CNY"),
    game("usd-5", 5, "USD"),
    game("cny-100", 100, "CNY"),
    game("no-price", null, null)
  ];

  assert.deepEqual(sortWishlist(games, "target_price").map((item) => item.id), [
    "cny-100",
    "cny-300",
    "usd-5",
    "usd-20",
    "no-price"
  ]);
});

test("target price sorting keeps same-currency ties stable", () => {
  const games = [game("first", 100, "JPY"), game("second", 100, "JPY")];

  assert.deepEqual(sortWishlist(games, "target_price").map((item) => item.id), ["first", "second"]);
});
