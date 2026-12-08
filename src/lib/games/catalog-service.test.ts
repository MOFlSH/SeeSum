import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { toGameDTO, type MapperGame } from "./mappers";
import { createGameCatalogService, type GameCatalogService } from "./catalog-service";
import type {
  GameAcquisitionType,
  GameMediaFormat,
  GameOwnershipStatus,
  GamePlayStatus
} from "./types";

let tmpRoot: string;
let prisma: PrismaClient;
let service: GameCatalogService;

/** 测试文件共享一个临时 SQLite 数据库；每个数据库测试前清空游戏相关表实现隔离。 */
before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-catalog-test-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) });
  service = createGameCatalogService(prisma);
});

beforeEach(async () => {
  await prisma.gameAddOn.deleteMany();
  await prisma.gameOwnership.deleteMany();
  await prisma.gameWish.deleteMany();
  await prisma.gameExternalLink.deleteMany();
  await prisma.game.deleteMany();
});

after(async () => {
  await prisma?.$disconnect();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function gameRow(overrides: Partial<MapperGame> = {}): MapperGame {
  return {
    id: "g1",
    title: "Test Game",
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
    deletedAt: null,
    createdAt: new Date("2025-01-01T00:00:00.000Z"),
    updatedAt: new Date("2025-01-01T00:00:00.000Z"),
    ...overrides
  };
}

function ownershipRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "o1",
    gameId: "g1",
    editionName: null,
    platform: "Steam",
    region: null,
    mediaFormat: "DIGITAL" as GameMediaFormat,
    acquisitionType: "PURCHASED" as GameAcquisitionType,
    ownershipStatus: "ACTIVE" as GameOwnershipStatus,
    store: null,
    purchaseChannel: null,
    orderNumber: null,
    originalPrice: null,
    originalCurrency: null,
    paidAmountCny: 100,
    purchaseDate: new Date("2025-01-01T00:00:00.000Z"),
    soldOriginalPrice: null,
    soldOriginalCurrency: null,
    soldAmountCny: null,
    soldDate: null,
    soldChannel: null,
    wishTargetPriceSnapshot: null,
    wishTargetCurrencySnapshot: null,
    deletedAt: null,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    addOns: [],
    ...overrides
  };
}

// ===== mappers =====

test("toGameDTO computes nested cost summaries", () => {
  const ownerships = [
    ownershipRow({
      id: "o-active",
      paidAmountCny: 68,
      addOns: [
        {
          id: "a1",
          ownershipId: "o-active",
          name: "DLC",
          type: "DLC",
          originalAmount: 30,
          originalCurrency: "CNY",
          paidAmountCny: 30,
          purchaseDate: null,
          purchaseChannel: null,
          orderNumber: null,
          includeInCost: true,
          description: null,
          attachment: null,
          deletedAt: null,
          createdAt: "2025-01-02T00:00:00.000Z",
          updatedAt: "2025-01-02T00:00:00.000Z"
        }
      ]
    }),
    ownershipRow({
      id: "o-sold",
      platform: "Switch",
      ownershipStatus: "SOLD",
      paidAmountCny: 300,
      soldAmountCny: 150
    })
  ];

  const dto = toGameDTO(gameRow(), ownerships, null, []);

  assert.equal(dto.summary.activeOwnershipCount, 1);
  assert.equal(dto.summary.allOwnershipCount, 2);
  assert.equal(dto.summary.currentInvested, 98, "当前持有投入只含 ACTIVE 版本与计入成本的追加消费");
  assert.equal(dto.summary.totalInvested, 398);
  assert.equal(dto.summary.recovered, 150);
  assert.equal(dto.summary.realCost, 248);
  assert.deepEqual(dto.ownerships[0].cost, { invested: 98, recovered: 0, realCost: 98 });
});

test("toGameDTO collects unique sorted active platforms", () => {
  const ownerships = [
    ownershipRow({ id: "o1", platform: "Switch" }),
    ownershipRow({ id: "o2", platform: "Steam" }),
    ownershipRow({ id: "o3", platform: "Switch" }),
    ownershipRow({ id: "o4", platform: "PS5", ownershipStatus: "SOLD" })
  ];
  const dto = toGameDTO(gameRow(), ownerships, null, []);
  assert.deepEqual(dto.summary.platforms, ["Steam", "Switch"]);
});

test("toGameDTO keeps null rating and ignores soft-deleted ownerships", () => {
  const ownerships = [
    ownershipRow({ id: "o-deleted", platform: "Epic", deletedAt: new Date("2025-02-01T00:00:00.000Z") }),
    ownershipRow({ id: "o-active", platform: "GOG" })
  ];
  const dto = toGameDTO(gameRow({ rating: null }), ownerships, null, []);
  assert.equal(dto.rating, null);
  assert.equal(dto.summary.allOwnershipCount, 1);
  assert.deepEqual(dto.summary.platforms, ["GOG"]);
});

test("toGameDTO maps wish and external links", () => {
  const wish = {
    id: "w1",
    gameId: "g1",
    desiredPlatform: "Switch",
    priority: "HIGH" as const,
    targetPrice: 350,
    targetCurrency: "CNY",
    notes: "等降价",
    createdAt: new Date("2025-01-01T00:00:00.000Z"),
    updatedAt: new Date("2025-01-01T00:00:00.000Z")
  };
  const links = [
    { id: "l1", source: "steam", externalId: "1245620", url: "https://store.steampowered.com/app/1245620/", lastSyncedAt: new Date("2025-01-01T00:00:00.000Z") }
  ];
  const dto = toGameDTO(gameRow(), [], wish, links);
  assert.equal(dto.wish?.priority, "HIGH");
  assert.equal(dto.externalLinks[0].externalId, "1245620");
});

// ===== catalog service =====

test("create returns a DTO with catalog defaults", async () => {
  const dto = await service.create({ title: "塞尔达传说 王国之泪" });
  assert.equal(dto.title, "塞尔达传说 王国之泪");
  assert.equal(dto.playStatus, "BACKLOG");
  assert.equal(dto.rating, null);
  assert.deepEqual(dto.summary.platforms, []);
});

test("create and update keep a stable fallback sort title without overwriting custom keys", async () => {
  const fallback = await service.create({ title: "Zelda" });
  const custom = await service.create({ title: "The Witcher", sortTitle: "Witcher" });
  await service.update(fallback.id, { title: "Animal Crossing" });
  await service.update(custom.id, { title: "The Witcher 3" });
  await prisma.gameOwnership.createMany({
    data: [fallback, custom].map((game) => ({
      gameId: game.id,
      platform: "Switch",
      mediaFormat: "CARTRIDGE" as const,
      acquisitionType: "PURCHASED" as const,
      paidAmountCny: 100
    })).concat({
      gameId: (await service.create({ title: "Zelda" })).id,
      platform: "Switch",
      mediaFormat: "CARTRIDGE" as const,
      acquisitionType: "PURCHASED" as const,
      paidAmountCny: 100
    })
  });

  const rows = await service.list({ view: "library", sort: "title" });
  assert.deepEqual(rows.map((row) => row.title), ["Animal Crossing", "The Witcher 3", "Zelda"]);
  assert.equal((await service.getById(custom.id))?.sortTitle, "Witcher");
});

test("list view=library excludes wishlist-only games and soft-deleted catalogs", async () => {
  const owned = await service.create({ title: "Owned Game" });
  const wishOnly = await service.create({ title: "Wish Game" });
  await prisma.gameOwnership.create({
    data: {
      gameId: owned.id,
      platform: "Switch",
      mediaFormat: "CARTRIDGE",
      acquisitionType: "PURCHASED",
      paidAmountCny: 350,
      purchaseDate: new Date("2026-01-01T00:00:00.000Z")
    }
  });
  await prisma.gameWish.create({ data: { gameId: wishOnly.id, priority: "MEDIUM" } });

  const library = await service.list({ view: "library" });
  assert.ok(library.some((g) => g.id === owned.id));
  assert.ok(!library.some((g) => g.id === wishOnly.id));

  const wishlist = await service.list({ view: "wishlist" });
  assert.ok(wishlist.some((g) => g.id === wishOnly.id));
});

test("list filters by search, platform, and play status", async () => {
  const game = await service.create({ title: "Hollow Knight", playStatus: "FINISHED" });
  const other = await service.create({ title: "Celeste", playStatus: "BACKLOG" });
  await prisma.gameOwnership.create({
    data: { gameId: game.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 36 }
  });
  await prisma.gameOwnership.create({
    data: { gameId: other.id, platform: "Switch", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 78 }
  });

  const bySearch = await service.list({ view: "library", search: "hollow" });
  assert.deepEqual(bySearch.map((g) => g.id), [game.id]);

  const byPlatform = await service.list({ view: "library", platform: "Switch" });
  assert.deepEqual(byPlatform.map((g) => g.id), [other.id]);

  const byStatus = await service.list({ view: "library", playStatus: "FINISHED" });
  assert.deepEqual(byStatus.map((g) => g.id), [game.id]);
});

test("wishlist filters independently match priority and desired platform", async () => {
  const switchHigh = await service.create({ title: "Switch High" });
  const steamHigh = await service.create({ title: "Steam High" });
  const switchLow = await service.create({ title: "Switch Low" });
  await prisma.gameWish.createMany({
    data: [
      { gameId: switchHigh.id, priority: "HIGH", desiredPlatform: "Switch" },
      { gameId: steamHigh.id, priority: "HIGH", desiredPlatform: "Steam" },
      { gameId: switchLow.id, priority: "LOW", desiredPlatform: "Switch" }
    ]
  });

  const filtered = await service.list({ view: "wishlist", wishPriority: "HIGH", wishPlatform: "Switch" });
  assert.deepEqual(filtered.map((game) => game.id), [switchHigh.id]);
});

test("list sorts by current invested and total invested", async () => {
  const cheap = await service.create({ title: "Cheap" });
  const pricey = await service.create({ title: "Pricey" });
  await prisma.gameOwnership.create({
    data: { gameId: cheap.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 50 }
  });
  await prisma.gameOwnership.create({
    data: { gameId: pricey.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 400 }
  });

  const byTotal = await service.list({ view: "library", sort: "total_invested" });
  assert.equal(byTotal[0]?.id, pricey.id);
  assert.equal(byTotal[1].id, cheap.id);
});

test("findDuplicates strong match by external id", async () => {
  const game = await service.create({ title: "Elden Ring" });
  await prisma.gameExternalLink.create({
    data: { gameId: game.id, source: "steam", externalId: "1245620" }
  });
  const matches = await service.findDuplicates({
    title: "Elden Ring",
    externalLinks: [{ source: "steam", externalId: "1245620" }]
  });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].matchType, "strong");
  assert.equal(matches[0].gameId, game.id);
});

test("findDuplicates high match by normalized title, year, and developer", async () => {
  await service.create({ title: "Hollow Knight", developer: "Team Cherry", releaseDate: new Date("2017-02-24T00:00:00.000Z") });
  const matches = await service.findDuplicates({
    title: "hollow knight",
    developer: "Team Cherry",
    releaseDate: new Date("2017-02-24T00:00:00.000Z")
  });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].matchType, "high");
});

test("findDuplicates medium match by title only", async () => {
  await service.create({ title: "Stardew Valley" });
  const matches = await service.findDuplicates({ title: "stardew valley" });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].matchType, "medium");
});

test("findDuplicates returns no matches and never merges", async () => {
  const celeste = await service.create({ title: "Celeste" });
  await prisma.gameOwnership.create({
    data: { gameId: celeste.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 30 }
  });
  const matches = await service.findDuplicates({ title: "Totally Different Game" });
  assert.deepEqual(matches, []);
  const all = await service.list({ view: "library", search: "Celeste" });
  assert.equal(all.length, 1, "重复识别不得自动合并记录");
});

test("merge moves ownerships and external links, resolves wish, soft deletes source", async () => {
  const source = await service.create({ title: "Source Game" });
  const target = await service.create({ title: "Target Game" });
  await prisma.gameOwnership.create({
    data: { gameId: source.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 100 }
  });
  await prisma.gameExternalLink.create({
    data: { gameId: source.id, source: "steam", externalId: "123" }
  });

  const merged = await service.merge({
    sourceId: source.id,
    targetId: target.id,
    selectedFields: { title: "Source Game" },
    wishResolution: "keep_target"
  });

  assert.equal(merged.title, "Source Game", "保留源标题");
  assert.equal(merged.ownerships.length, 1);
  assert.equal(merged.ownerships[0].gameId, target.id);
  assert.equal(merged.externalLinks.length, 1);
  assert.equal(merged.externalLinks[0].externalId, "123");

  const sourceAfter = await service.getById(source.id);
  assert.ok(sourceAfter?.deletedAt, "源档案必须被软删除");
  assert.equal(sourceAfter.ownerships.length, 0, "持有版本已迁移走");
});

test("merge rejects same game and missing games with stable codes", async () => {
  await assert.rejects(
    service.merge({ sourceId: "x", targetId: "x", selectedFields: {} }),
    (error) => (error as { code: string }).code === "MERGE_SAME_GAME"
  );
  await assert.rejects(
    service.merge({ sourceId: "missing", targetId: "also-missing", selectedFields: {} }),
    (error) => (error as { code: string }).code === "GAME_NOT_FOUND"
  );
});

test("softDelete then restore round-trips", async () => {
  const game = await service.create({ title: "Round Trip" });
  await service.softDelete(game.id);
  assert.ok((await service.getById(game.id))?.deletedAt);
  await service.restore(game.id);
  assert.equal((await service.getById(game.id))?.deletedAt, null);
});

test("syncMetadata updates catalog fields without overwriting rating, play status, or notes", async () => {
  const game = await service.create({ title: "Old Title", playStatus: "FINISHED", rating: 8.5, notes: "keep me" });
  const synced = await service.syncMetadata(game.id, {
    title: "New Title",
    developer: "New Dev",
    originalTitle: "原题"
  });
  assert.equal(synced.title, "New Title");
  assert.equal(synced.developer, "New Dev");
  assert.equal(synced.playStatus, "FINISHED", "元数据同步不得覆盖游玩状态");
  assert.equal(synced.rating, 8.5, "元数据同步不得覆盖评分");
  assert.equal(synced.notes, "keep me", "元数据同步不得覆盖备注");
});

test("update rejects unknown game with GAME_NOT_FOUND", async () => {
  await assert.rejects(
    service.update("missing-id", { title: "X" }),
    (error) => (error as { code: string }).code === "GAME_NOT_FOUND"
  );
});

test("超过 500 款游戏仍完整排序并分页，摘要不随页码变化", async () => {
  const count = 501;
  await prisma.game.createMany({ data: Array.from({ length: count }, (_, i) => ({
    id: `large-${i}`, title: `Game ${String(i).padStart(3, "0")}`,
    updatedAt: new Date(i === 0 ? "2020-01-01" : "2026-01-01"),
  })) });
  await prisma.gameOwnership.createMany({ data: Array.from({ length: count }, (_, i) => ({
    id: `owned-${i}`, gameId: `large-${i}`, platform: "Steam", mediaFormat: "DIGITAL" as const,
    acquisitionType: "PURCHASED" as const, paidAmountCny: i === 0 ? 5000 : 1,
    purchaseDate: new Date("2026-01-01"),
  })) });
  const filters = { view: "library" as const, sort: "total_invested" as const };
  const first = await service.listPage(filters, { page: 1, pageSize: 48 });
  const second = await service.listPage(filters, { page: 2, pageSize: 48 });
  const last = await service.listPage(filters, { page: 11, pageSize: 48 });
  assert.equal(first.total, count);
  assert.equal(first.items[0].id, "large-0");
  assert.equal(first.items.length, 48);
  assert.equal(last.items.length, 21);
  assert.equal(first.summary.currentCollection, count);
  assert.equal(first.summary.currentInvested, 5500);
  assert.deepEqual(first.summary, second.summary);
  assert.deepEqual(first.summary, last.summary);
  assert.equal((await service.list(filters)).length, count);
});
