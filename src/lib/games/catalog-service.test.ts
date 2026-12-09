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
import { createGameWishService } from "./wish-service";
import { createGameOwnershipService } from "./ownership-service";
import { OTHER_PLATFORM_FILTER } from "./platforms";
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

// ===== 主机 / PC 分类与版本范围 =====

function crossPlatformOwnerships(gameId: string) {
  return [
    {
      id: `${gameId}-switch`,
      gameId,
      platform: "Switch",
      mediaFormat: "CARTRIDGE" as GameMediaFormat,
      acquisitionType: "PURCHASED" as GameAcquisitionType,
      paidAmountCny: 200,
      purchaseDate: new Date("2026-01-10T00:00:00.000Z")
    },
    {
      id: `${gameId}-steam`,
      gameId,
      platform: "Steam",
      mediaFormat: "DIGITAL" as GameMediaFormat,
      acquisitionType: "PURCHASED" as GameAcquisitionType,
      paidAmountCny: 80,
      purchaseDate: new Date("2026-02-10T00:00:00.000Z")
    }
  ];
}

test("Switch 200 + Steam 80: all/console/PC return 280/200/80 and one work each", async () => {
  const game = await service.create({ title: "Cross Platform Game" });
  await prisma.gameOwnership.createMany({ data: crossPlatformOwnerships(game.id) });

  const all = await service.listPage({ view: "library" }, { page: 1, pageSize: 48 });
  assert.equal(all.items.length, 1, "全部游戏中跨平台作品只显示一张卡片");
  assert.equal(all.items[0].summary.currentInvested, 280);
  assert.equal(all.items[0].summary.allOwnershipCount, 2);
  assert.equal(all.items[0].rangeSummary, undefined, "无分类条件时使用全量摘要");
  assert.equal(all.summary.currentCollection, 1);
  assert.equal(all.summary.currentInvested, 280);

  const consolePage = await service.listPage({ view: "library", category: "console" }, { page: 1, pageSize: 48 });
  assert.equal(consolePage.items.length, 1);
  assert.equal(consolePage.items[0].summary.currentInvested, 280, "详情全量摘要保持完整");
  assert.equal(consolePage.items[0].rangeSummary?.currentInvested, 200);
  assert.equal(consolePage.items[0].rangeSummary?.totalInvested, 200);
  assert.equal(consolePage.items[0].rangeSummary?.allOwnershipCount, 1);
  assert.deepEqual(consolePage.items[0].rangeSummary?.platforms, ["Switch"]);
  assert.equal(consolePage.summary.currentCollection, 1);
  assert.equal(consolePage.summary.currentInvested, 200);
  assert.equal(consolePage.summary.realCost, 200);

  const pcPage = await service.listPage({ view: "library", category: "pc" }, { page: 1, pageSize: 48 });
  assert.equal(pcPage.items.length, 1);
  assert.equal(pcPage.items[0].rangeSummary?.currentInvested, 80);
  assert.deepEqual(pcPage.items[0].rangeSummary?.platforms, ["Steam"]);
  assert.equal(pcPage.summary.currentCollection, 1);
  assert.equal(pcPage.summary.currentInvested, 80);
  assert.equal(pcPage.summary.realCost, 80);
});

test("category summary includes add-ons and sold versions in the same version range", async () => {
  const game = await service.create({ title: "Range Cost Game" });
  await prisma.gameOwnership.create({
    data: {
      id: "range-switch",
      gameId: game.id,
      platform: "Switch",
      mediaFormat: "CARTRIDGE",
      acquisitionType: "PURCHASED",
      paidAmountCny: 200
    }
  });
  await prisma.gameOwnership.create({
    data: {
      id: "range-steam",
      gameId: game.id,
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      ownershipStatus: "SOLD",
      paidAmountCny: 80,
      soldAmountCny: 60
    }
  });
  await prisma.gameAddOn.create({
    data: { ownershipId: "range-switch", name: "DLC", paidAmountCny: 30, includeInCost: true }
  });

  const consolePage = await service.listPage({ view: "library", category: "console" }, { page: 1, pageSize: 48 });
  assert.equal(consolePage.items[0].rangeSummary?.currentInvested, 230);
  assert.equal(consolePage.items[0].rangeSummary?.totalInvested, 230);
  assert.equal(consolePage.items[0].rangeSummary?.recovered, 0);

  const pcPage = await service.listPage({ view: "library", category: "pc" }, { page: 1, pageSize: 48 });
  assert.equal(pcPage.items[0].rangeSummary?.currentInvested, 0, "卖出后不计入当前持有投入");
  assert.equal(pcPage.items[0].rangeSummary?.totalInvested, 80);
  assert.equal(pcPage.items[0].rangeSummary?.recovered, 60);
  assert.equal(pcPage.items[0].rangeSummary?.realCost, 20);
  assert.equal(pcPage.summary.currentInvested, 0);

  // 软删除的版本不参与分类匹配和统计。
  await prisma.gameOwnership.update({ where: { id: "range-steam" }, data: { deletedAt: new Date() } });
  const pcAfterDelete = await service.list({ view: "library", category: "pc" });
  assert.deepEqual(pcAfterDelete, []);
  const consoleAfterDelete = await service.list({ view: "library", category: "console" });
  assert.equal(consoleAfterDelete[0].rangeSummary?.currentInvested, 230);
});

test("multiple ownership filters must be satisfied by the same version", async () => {
  const game = await service.create({ title: "Same Version Match" });
  await prisma.gameOwnership.createMany({
    data: [
      {
        id: "same-ps5",
        gameId: game.id,
        platform: "PS5",
        mediaFormat: "DIGITAL",
        acquisitionType: "PURCHASED",
        paidAmountCny: 100
      },
      {
        id: "same-switch",
        gameId: game.id,
        platform: "Switch",
        mediaFormat: "CARTRIDGE",
        acquisitionType: "GIFT",
        paidAmountCny: 0
      }
    ]
  });

  // PS5 数字版与 Switch 卡带不能被拼成「PS5 卡带」。
  const conflicting = await service.list({
    view: "library",
    category: "console",
    platform: "PS5",
    mediaFormat: "CARTRIDGE"
  });
  assert.deepEqual(conflicting, []);

  const ps5Digital = await service.list({
    view: "library",
    category: "console",
    platform: "PS5",
    mediaFormat: "DIGITAL"
  });
  assert.equal(ps5Digital.length, 1);
  assert.equal(ps5Digital[0].rangeSummary?.currentInvested, 100);

  // PS5 与 GIFT 也不能由不同版本分别满足。
  const ps5Gift = await service.list({
    view: "library",
    category: "console",
    platform: "PS5",
    acquisitionType: "GIFT"
  });
  assert.deepEqual(ps5Gift, []);

  const switchGift = await service.list({
    view: "library",
    category: "console",
    platform: "Switch",
    acquisitionType: "GIFT"
  });
  assert.equal(switchGift.length, 1);
});

test("category sorting and pagination use the same version range", async () => {
  const consoleHeavy = await service.create({ title: "Console Heavy" });
  const pcHeavy = await service.create({ title: "PC Heavy" });
  await prisma.gameOwnership.createMany({
    data: [
      { gameId: consoleHeavy.id, platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", paidAmountCny: 50 },
      { gameId: consoleHeavy.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 500 },
      { gameId: pcHeavy.id, platform: "PS5", mediaFormat: "DISC", acquisitionType: "PURCHASED", paidAmountCny: 200 },
      { gameId: pcHeavy.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 10 }
    ]
  });

  const sorted = await service.list({ view: "library", category: "console", sort: "total_invested" });
  assert.deepEqual(
    sorted.map((game) => game.id),
    [pcHeavy.id, consoleHeavy.id],
    "按主机版本金额排序，而不是被全量 PC 版本金额影响"
  );

  const firstPage = await service.listPage(
    { view: "library", category: "console", sort: "total_invested" },
    { page: 1, pageSize: 1 }
  );
  const secondPage = await service.listPage(
    { view: "library", category: "console", sort: "total_invested" },
    { page: 2, pageSize: 1 }
  );
  assert.deepEqual(firstPage.items.map((game) => game.id), [pcHeavy.id]);
  assert.deepEqual(secondPage.items.map((game) => game.id), [consoleHeavy.id]);
  assert.equal(firstPage.items[0].rangeSummary?.totalInvested, 200);
  assert.deepEqual(firstPage.summary, secondPage.summary, "摘要基于筛选后的完整集合，不随分页变化");
});

test("category + platform conflicts return a clear validation error", async () => {
  await assert.rejects(
    service.list({ view: "library", category: "pc", platform: "PS5" }),
    (error) =>
      (error as { code?: string; message?: string }).code === "INVALID_INPUT" &&
      /PS5/.test((error as { message: string }).message)
  );
  await assert.rejects(
    service.list({ view: "wishlist", category: "console", wishPlatform: "Steam" }),
    (error) => (error as { code?: string }).code === "INVALID_INPUT"
  );
});

test("wishlist category follows desiredPlatform and keeps unspecified wishes in all", async () => {
  const switchWish = await service.create({ title: "Switch Wish" });
  const steamWish = await service.create({ title: "Steam Wish" });
  const noPlatformWish = await service.create({ title: "No Platform Wish" });
  await prisma.gameWish.createMany({
    data: [
      { gameId: switchWish.id, priority: "HIGH", desiredPlatform: "Switch" },
      { gameId: steamWish.id, priority: "HIGH", desiredPlatform: "Steam" },
      { gameId: noPlatformWish.id, priority: "LOW", desiredPlatform: null }
    ]
  });

  const all = await service.list({ view: "wishlist" });
  assert.equal(all.length, 3);

  const consoleWishes = await service.list({ view: "wishlist", category: "console" });
  assert.deepEqual(consoleWishes.map((game) => game.id), [switchWish.id]);

  const pcWishes = await service.list({ view: "wishlist", category: "pc" });
  assert.deepEqual(pcWishes.map((game) => game.id), [steamWish.id]);

  const consoleWishPage = await service.listPage(
    { view: "wishlist", category: "console" },
    { page: 1, pageSize: 48 }
  );
  assert.deepEqual(consoleWishPage.items.map((game) => game.id), [switchWish.id]);

  // 愿望分类不能用持有版本反推：即便愿望游戏已有 Steam 版本，Switch 愿望仍属于主机。
  const ownedSteamWishSwitch = await service.create({ title: "Owned Steam Wish Switch" });
  await prisma.gameOwnership.create({
    data: {
      gameId: ownedSteamWishSwitch.id,
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      paidAmountCny: 10
    }
  });
  await prisma.gameWish.create({
    data: { gameId: ownedSteamWishSwitch.id, priority: "HIGH", desiredPlatform: "Switch" }
  });
  const consoleAfter = await service.list({ view: "wishlist", category: "console" });
  assert.ok(consoleAfter.some((game) => game.id === ownedSteamWishSwitch.id));
});

test("legacy Xbox, GOG, AppStore and custom platforms keep their raw values", async () => {
  const legacy = await service.create({ title: "Legacy Platforms" });
  const custom = await service.create({ title: "Custom Platform" });
  await prisma.gameOwnership.createMany({
    data: [
      { id: "legacy-xbox", gameId: legacy.id, platform: "Xbox", mediaFormat: "DISC", acquisitionType: "PURCHASED", paidAmountCny: 150 },
      { id: "legacy-gog", gameId: legacy.id, platform: "GOG", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 40 },
      { id: "legacy-appstore", gameId: legacy.id, platform: "AppStore", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 18 },
      { id: "legacy-custom", gameId: custom.id, platform: "某平台", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 6 }
    ]
  });

  const all = await service.list({ view: "library" });
  assert.equal(all.length, 2);

  const consoleGames = await service.list({ view: "library", category: "console" });
  assert.deepEqual(consoleGames.map((game) => game.id), [legacy.id]);
  assert.equal(consoleGames[0].rangeSummary?.currentInvested, 150, "Xbox 归入主机且不混入其他旧平台");

  const pcGames = await service.list({ view: "library", category: "pc" });
  assert.equal(pcGames[0].rangeSummary?.currentInvested, 40, "GOG 归入 PC，AppStore 不归入 PC");

  const platformRows = await prisma.gameOwnership.findMany({ select: { platform: true } });
  assert.deepEqual(
    new Set(platformRows.map((row) => row.platform)),
    new Set(["AppStore", "GOG", "Xbox", "某平台"]),
    "分类派生不重写原始平台值"
  );

  const wishService = createGameWishService(prisma);
  await wishService.upsert(custom.id, { desiredPlatform: "某平台", priority: "HIGH" });
  await wishService.upsert(custom.id, { priority: "LOW" });
  const wish = await prisma.gameWish.findUnique({ where: { gameId: custom.id } });
  assert.equal(wish?.desiredPlatform, "某平台", "旧自由文本愿望在未修改平台时原样保留");
  assert.equal(wish?.priority, "LOW");

  const ownershipService = createGameOwnershipService(prisma);
  const edited = await ownershipService.update(legacy.id, "legacy-xbox", { editionName: "标准版" });
  assert.equal(edited.platform, "Xbox", "编辑其他字段时不改写旧平台");
  assert.equal(edited.editionName, "标准版");
});

// ===== 审核修复回归：分页字段、平台归一化、其他集合 =====

test("listPage applies mediaFormat and store filters instead of dropping matches", async () => {
  const game = await service.create({ title: "Filtered Format Game" });
  await prisma.gameOwnership.createMany({
    data: [
      {
        id: "filter-steam",
        gameId: game.id,
        platform: "Steam",
        mediaFormat: "DIGITAL",
        store: "Steam",
        acquisitionType: "PURCHASED",
        paidAmountCny: 80
      },
      {
        id: "filter-switch",
        gameId: game.id,
        platform: "Switch",
        mediaFormat: "CARTRIDGE",
        store: "Nintendo eShop",
        acquisitionType: "PURCHASED",
        paidAmountCny: 200
      }
    ]
  });

  const cartridgePage = await service.listPage(
    { view: "library", mediaFormat: "CARTRIDGE" },
    { page: 1, pageSize: 48 }
  );
  assert.equal(cartridgePage.total, 1, "载体条件从分页摘要字段读取后仍应命中");
  assert.equal(cartridgePage.items.length, 1);
  assert.equal(cartridgePage.items[0].rangeSummary?.currentInvested, 200);
  assert.equal(cartridgePage.items[0].rangeSummary?.allOwnershipCount, 1);

  const storePage = await service.listPage(
    { view: "library", store: "Nintendo eShop" },
    { page: 1, pageSize: 48 }
  );
  assert.equal(storePage.total, 1, "商店条件从分页摘要字段读取后仍应命中");
  assert.equal(storePage.items[0].rangeSummary?.currentInvested, 200);

  const combined = await service.listPage(
    { view: "library", platform: "Switch", mediaFormat: "CARTRIDGE", store: "Nintendo eShop" },
    { page: 1, pageSize: 48 }
  );
  assert.equal(combined.total, 1);
  assert.equal(combined.items[0].rangeSummary?.currentInvested, 200);

  const conflicting = await service.listPage(
    { view: "library", platform: "Switch", mediaFormat: "CARTRIDGE", store: "Steam" },
    { page: 1, pageSize: 48 }
  );
  assert.equal(conflicting.total, 0, "不同版本不能拼接满足多条件");

  const fullList = await service.list({ view: "library", mediaFormat: "CARTRIDGE" });
  assert.deepEqual(fullList.map((item) => item.id), cartridgePage.items.map((item) => item.id));
});

test("lowercase and padded legacy platforms match the same category and filters", async () => {
  const lowercase = await service.create({ title: "Lowercase Steam" });
  const alias = await service.create({ title: "Alias Switch" });
  await prisma.gameOwnership.createMany({
    data: [
      {
        id: "lower-steam",
        gameId: lowercase.id,
        platform: " steam ",
        mediaFormat: "DIGITAL",
        acquisitionType: "PURCHASED",
        paidAmountCny: 50
      },
      {
        id: "alias-switch",
        gameId: alias.id,
        platform: "Nintendo Switch",
        mediaFormat: "CARTRIDGE",
        acquisitionType: "PURCHASED",
        paidAmountCny: 120
      }
    ]
  });

  const all = await service.list({ view: "library" });
  assert.equal(all.length, 2, "全部游戏仍能看到历史写法");

  const pc = await service.list({ view: "library", category: "pc" });
  assert.deepEqual(pc.map((game) => game.id), [lowercase.id], "小写 / 空格平台进入 PC 分类");
  assert.equal(pc[0].rangeSummary?.currentInvested, 50);

  const pcPage = await service.listPage(
    { view: "library", category: "pc" },
    { page: 1, pageSize: 48 }
  );
  assert.deepEqual(pcPage.items.map((game) => game.id), [lowercase.id]);

  const steamPlatform = await service.list({ view: "library", platform: "Steam" });
  assert.deepEqual(steamPlatform.map((game) => game.id), [lowercase.id]);
  const steamPlatformPage = await service.listPage(
    { view: "library", platform: "steam" },
    { page: 1, pageSize: 48 }
  );
  assert.deepEqual(steamPlatformPage.items.map((game) => game.id), [lowercase.id]);

  const consoleGames = await service.list({ view: "library", category: "console" });
  assert.deepEqual(consoleGames.map((game) => game.id), [alias.id], "别名进入主机分类");
  assert.equal(consoleGames[0].rangeSummary?.currentInvested, 120);
});

test("wishlist platform matching handles lowercase, padding, and aliases", async () => {
  const paddedSteam = await service.create({ title: "Padded Steam Wish" });
  const aliasSwitch = await service.create({ title: "Alias Switch Wish" });
  const custom = await service.create({ title: "Custom Wish" });
  const noPlatform = await service.create({ title: "No Platform Wish" });
  await prisma.gameWish.createMany({
    data: [
      { gameId: paddedSteam.id, priority: "HIGH", desiredPlatform: " steam " },
      { gameId: aliasSwitch.id, priority: "HIGH", desiredPlatform: "Nintendo Switch" },
      { gameId: custom.id, priority: "LOW", desiredPlatform: "某 平台" },
      { gameId: noPlatform.id, priority: "LOW", desiredPlatform: null }
    ]
  });

  assert.deepEqual(
    (await service.list({ view: "wishlist", category: "pc" })).map((game) => game.id),
    [paddedSteam.id]
  );
  assert.deepEqual(
    (await service.list({ view: "wishlist", category: "console" })).map((game) => game.id),
    [aliasSwitch.id]
  );
  assert.deepEqual(
    (await service.list({ view: "wishlist", wishPlatform: "Steam" })).map((game) => game.id),
    [paddedSteam.id]
  );
  assert.deepEqual(
    (await service.listPage({ view: "wishlist", category: "console" }, { page: 1, pageSize: 48 })).items.map(
      (game) => game.id
    ),
    [aliasSwitch.id]
  );
});

test("other/unclassified collection finds custom and legacy platforms without mixing console or PC", async () => {
  const custom = await service.create({ title: "自定义平台游戏" });
  const appStore = await service.create({ title: "AppStore 游戏" });
  const other = await service.create({ title: "Other 游戏" });
  const steam = await service.create({ title: "Steam 游戏" });
  await prisma.gameOwnership.createMany({
    data: [
      { id: "other-custom", gameId: custom.id, platform: "某平台", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 7 },
      { id: "other-appstore", gameId: appStore.id, platform: "AppStore", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 5 },
      { id: "other-generic", gameId: other.id, platform: "Other", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 3 },
      { id: "other-steam", gameId: steam.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 10 }
    ]
  });

  const otherPage = await service.listPage(
    { view: "library", platform: OTHER_PLATFORM_FILTER },
    { page: 1, pageSize: 48 }
  );
  assert.deepEqual(
    new Set(otherPage.items.map((game) => game.id)),
    new Set([custom.id, appStore.id, other.id]),
    "其他集合包含 AppStore、Other 与自定义平台"
  );
  assert.equal(otherPage.summary.currentInvested, 15);
  assert.ok(!otherPage.items.some((game) => game.id === steam.id));

  const customOnly = await service.list({ view: "library", platform: "某平台" });
  assert.deepEqual(customOnly.map((game) => game.id), [custom.id]);
  assert.equal(customOnly[0].rangeSummary?.currentInvested, 7);

  assert.deepEqual((await service.list({ view: "library", category: "pc" })).map((game) => game.id), [steam.id]);
  assert.deepEqual((await service.list({ view: "library", category: "console" })), []);
});

test("other/unclassified wishlist collection excludes unspecified platform wishes", async () => {
  const customWish = await service.create({ title: "自定义愿望" });
  const noPlatformWish = await service.create({ title: "未指定愿望" });
  await prisma.gameWish.createMany({
    data: [
      { gameId: customWish.id, priority: "HIGH", desiredPlatform: "某平台" },
      { gameId: noPlatformWish.id, priority: "LOW", desiredPlatform: null }
    ]
  });

  const otherWishes = await service.list({ view: "wishlist", wishPlatform: OTHER_PLATFORM_FILTER });
  assert.deepEqual(otherWishes.map((game) => game.id), [customWish.id]);
  assert.equal((await service.list({ view: "wishlist" })).length, 2);
});

test("PS  4 with internal double spaces stays in console list, page, and platform filters", async () => {
  const psGame = await service.create({ title: "PS 双空格游戏" });
  const fake = await service.create({ title: "PSP 模拟器" });
  await prisma.gameOwnership.createMany({
    data: [
      {
        id: "ps-space-4",
        gameId: psGame.id,
        platform: "PS  4",
        mediaFormat: "DISC",
        acquisitionType: "PURCHASED",
        paidAmountCny: 120
      },
      {
        id: "psp-custom",
        gameId: fake.id,
        platform: "PSP 模拟器",
        mediaFormat: "DIGITAL",
        acquisitionType: "PURCHASED",
        paidAmountCny: 9
      }
    ]
  });

  const all = await service.list({ view: "library" });
  assert.equal(all.length, 2);

  const consoleGames = await service.list({ view: "library", category: "console" });
  assert.deepEqual(consoleGames.map((game) => game.id), [psGame.id], "PS  4 归一化后属于主机");
  assert.equal(consoleGames[0].rangeSummary?.currentInvested, 120);

  const consolePage = await service.listPage(
    { view: "library", category: "console" },
    { page: 1, pageSize: 48 }
  );
  assert.deepEqual(consolePage.items.map((game) => game.id), [psGame.id]);
  assert.equal(consolePage.summary.currentInvested, 120);

  const ps4 = await service.list({ view: "library", platform: "PS4" });
  assert.deepEqual(ps4.map((game) => game.id), [psGame.id], "具体平台筛选也命中双空格写法");
  const ps4Page = await service.listPage(
    { view: "library", platform: "PS4" },
    { page: 1, pageSize: 48 }
  );
  assert.deepEqual(ps4Page.items.map((game) => game.id), [psGame.id]);

  assert.deepEqual((await service.list({ view: "library", category: "pc" })), []);
  assert.ok(
    !(await service.list({ view: "library", category: "console" })).some((game) => game.id === fake.id),
    "预筛选放宽后仍不能把 PSP 自定义平台误判为主机"
  );
});

test("wishlist platform matching also covers internal double spaces", async () => {
  const wish = await service.create({ title: "PS  4 愿望" });
  await prisma.gameWish.create({
    data: { gameId: wish.id, priority: "HIGH", desiredPlatform: "PS  4" }
  });

  assert.deepEqual(
    (await service.list({ view: "wishlist", category: "console" })).map((game) => game.id),
    [wish.id]
  );
  assert.deepEqual(
    (await service.listPage({ view: "wishlist", category: "console" }, { page: 1, pageSize: 48 })).items.map(
      (game) => game.id
    ),
    [wish.id]
  );
  assert.deepEqual(
    (await service.list({ view: "wishlist", wishPlatform: "PS4" })).map((game) => game.id),
    [wish.id]
  );
});
