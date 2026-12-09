import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { createGameImportService, type GameImportService, type ImportCandidateSnapshot } from "./import-service";

let tmpRoot: string;
let prisma: PrismaClient;
let service: GameImportService;

const candidate: ImportCandidateSnapshot = {
  source: "steam",
  externalId: "1245620",
  title: "Hollow Knight",
  originalTitle: null,
  releaseDate: new Date("2017-02-24T00:00:00.000Z"),
  developer: "Team Cherry",
  publisher: "Team Cherry",
  genres: "Action,Metroidvania",
  coverUrl: null
};

before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-import-test-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) });
  service = createGameImportService(prisma);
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

test("classify: strong external id match returns ADD_OWNERSHIP", async () => {
  const game = await prisma.game.create({ data: { title: "Hollow Knight" } });
  await prisma.gameExternalLink.create({ data: { gameId: game.id, source: "steam", externalId: "1245620" } });

  const result = await service.classify(candidate);
  assert.equal(result.klass, "ADD_OWNERSHIP");
  assert.equal(result.matches[0]?.gameId, game.id);
});

test("classify: same game and platform returns EXACT_OWNERSHIP_EXISTS", async () => {
  const game = await prisma.game.create({ data: { title: "Hollow Knight" } });
  await prisma.gameExternalLink.create({ data: { gameId: game.id, source: "steam", externalId: "1245620" } });
  await prisma.gameOwnership.create({
    data: {
      gameId: game.id,
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      paidAmountCny: 36,
      ownershipStatus: "ACTIVE"
    }
  });

  const result = await service.classify({ ...candidate, platformHint: "Steam" });
  assert.equal(result.klass, "EXACT_OWNERSHIP_EXISTS");
});

test("classify: title/year/developer match returns POSSIBLE_DUPLICATE", async () => {
  await prisma.game.create({
    data: { title: "Hollow Knight", developer: "Team Cherry", releaseDate: new Date("2017-02-24T00:00:00.000Z") }
  });

  const result = await service.classify(candidate);
  assert.equal(result.klass, "POSSIBLE_DUPLICATE");
  assert.ok(result.matches.length > 0);
});

test("classify: no match returns NEW_GAME", async () => {
  await prisma.game.create({ data: { title: "Totally Different Game" } });
  const result = await service.classify(candidate);
  assert.equal(result.klass, "NEW_GAME");
  assert.deepEqual(result.matches, []);
});

test("classify: different platform on existing game returns ADD_OWNERSHIP", async () => {
  const game = await prisma.game.create({ data: { title: "Hollow Knight" } });
  await prisma.gameExternalLink.create({ data: { gameId: game.id, source: "steam", externalId: "1245620" } });
  await prisma.gameOwnership.create({
    data: {
      gameId: game.id,
      platform: "Switch",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      paidAmountCny: 78,
      ownershipStatus: "ACTIVE"
    }
  });

  const result = await service.classify({ ...candidate, platformHint: "Steam" });
  assert.equal(result.klass, "ADD_OWNERSHIP");
});

test("import: ownership destination creates catalog, external link, and ownership", async () => {
  const result = await service.importCandidate({
    destination: "ownership",
    candidateSnapshot: candidate,
    ownershipInput: {
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      paidAmountCny: 36
    }
  });

  assert.ok(result.game.id);
  assert.ok(result.ownership);
  assert.equal(result.ownership.platform, "Steam");
  assert.equal(result.ownership.paidAmountCny, 36);
  assert.equal(result.wish, undefined);

  const link = await prisma.gameExternalLink.findFirst({ where: { gameId: result.game.id } });
  assert.ok(link);
  assert.equal(link?.source, "steam");
  assert.equal(link?.externalId, "1245620");
});

test("import: description from the candidate snapshot is stored on the new catalog", async () => {
  const result = await service.importCandidate({
    destination: "ownership",
    candidateSnapshot: { ...candidate, description: "A silent knight descends into Hallownest." },
    ownershipInput: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 36 }
  });

  const stored = await prisma.game.findUniqueOrThrow({ where: { id: result.game.id } });
  assert.equal(stored.description, "A silent knight descends into Hallownest.");
  assert.equal(result.game.description, "A silent knight descends into Hallownest.");
});

test("import: reusing a catalog keeps its description when the snapshot has none", async () => {
  const game = await prisma.game.create({ data: { title: "Hollow Knight", description: "已有简介" } });
  await prisma.gameExternalLink.create({ data: { gameId: game.id, source: "steam", externalId: "1245620" } });

  await service.importCandidate({
    destination: "ownership",
    candidateSnapshot: candidate,
    ownershipInput: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "FREE_CLAIM" }
  });

  const after = await prisma.game.findUniqueOrThrow({ where: { id: game.id } });
  assert.equal(after.description, "已有简介");
});

test("import: metadata sync updates title but never overwrites rating, play status, or notes", async () => {
  const game = await prisma.game.create({
    data: { title: "Old Title", playStatus: "FINISHED", rating: 8.5, notes: "keep" }
  });
  await prisma.gameExternalLink.create({
    data: { gameId: game.id, source: "steam", externalId: "1245620" }
  });

  const result = await service.importCandidate({
    destination: "ownership",
    candidateSnapshot: { ...candidate, title: "New Title" },
    ownershipInput: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "FREE_CLAIM" }
  });

  const after = await prisma.game.findUniqueOrThrow({ where: { id: game.id } });
  assert.equal(result.game.id, game.id, "应复用档案而非新建");
  assert.equal(after.title, "New Title");
  assert.equal(after.playStatus, "FINISHED");
  assert.equal(after.rating, 8.5);
  assert.equal(after.notes, "keep");
});

test("import: wishlist destination upserts wish and creates catalog", async () => {
  const result = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: { ...candidate, platformHint: "Switch" },
    wishInput: { desiredPlatform: "Switch", priority: "HIGH", targetPrice: 200, targetCurrency: "CNY" }
  });

  assert.ok(result.game.id);
  assert.ok(result.wish);
  assert.equal(result.wish.priority, "HIGH");
  assert.equal(result.wish.targetPrice, 200);
  assert.equal(result.ownership, undefined);

  const wishCount = await prisma.gameWish.count();
  assert.equal(wishCount, 1);
});

test("import: second wishlist import on same game is idempotent upsert", async () => {
  const first = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: { ...candidate, platformHint: "Switch" },
    wishInput: { desiredPlatform: "Switch", priority: "LOW" }
  });

  const second = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: { ...candidate, platformHint: "Switch" },
    wishInput: { desiredPlatform: "Switch", priority: "HIGH" }
  });

  assert.equal(second.game.id, first.game.id, "同一档案应复用");
  const wishes = await prisma.gameWish.findMany();
  assert.equal(wishes.length, 1, "愿望单应保持单条");
  assert.equal(wishes[0]?.priority, "HIGH");
});

test("import: purchased via external source without amount warns instead of inventing price", async () => {
  const result = await service.importCandidate({
    destination: "ownership",
    candidateSnapshot: candidate,
    ownershipInput: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED" }
  });

  assert.equal(result.ownership?.paidAmountCny, null, "不得虚构价格");
  assert.ok(
    result.warnings.some((w) => w.includes("不提供实际支付金额")),
    "应提示用户补全金额"
  );
});

test("import: possible duplicate can be explicitly imported into an existing catalog", async () => {
  const target = await prisma.game.create({ data: { title: "Hollow Knight", developer: "Team Cherry" } });
  const result = await service.importCandidate({
    destination: "ownership",
    candidateSnapshot: { ...candidate, externalId: "target-import" },
    duplicateDecision: { action: "use_existing", targetGameId: target.id },
    ownershipInput: { platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", paidAmountCny: 200 }
  });

  assert.equal(result.game.id, target.id);
  assert.equal(await prisma.game.count(), 1);
  assert.equal(await prisma.gameOwnership.count({ where: { gameId: target.id } }), 1);
  assert.equal(await prisma.gameExternalLink.count({ where: { gameId: target.id, externalId: "target-import" } }), 1);
});

test("import: missing duplicate target is rejected", async () => {
  await assert.rejects(
    service.importCandidate({
      destination: "ownership",
      candidateSnapshot: { ...candidate, externalId: "missing-target" },
      duplicateDecision: { action: "use_existing", targetGameId: "does-not-exist" },
      ownershipInput: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "FREE_CLAIM" }
    }),
    (error: unknown) => (error as { code?: string }).code === "GAME_NOT_FOUND"
  );
  assert.equal(await prisma.game.count(), 0);
});

test("import: create_separate explicitly allows a weak duplicate", async () => {
  const existing = await prisma.game.create({ data: { title: "Hollow Knight", developer: "Team Cherry" } });
  const result = await service.importCandidate({
    destination: "ownership",
    candidateSnapshot: { ...candidate, externalId: "separate-import" },
    duplicateDecision: { action: "create_separate" },
    ownershipInput: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "FREE_CLAIM" }
  });

  assert.notEqual(result.game.id, existing.id);
  assert.equal(await prisma.game.count(), 2);
});

test("import: weak duplicate without a decision never writes", async () => {
  await prisma.game.create({ data: { title: "Hollow Knight", developer: "Team Cherry" } });
  await assert.rejects(
    service.importCandidate({
      destination: "ownership",
      candidateSnapshot: { ...candidate, externalId: "needs-confirmation" },
      ownershipInput: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "FREE_CLAIM" }
    }),
    (error: unknown) => (error as { code?: string }).code === "GAME_DUPLICATE"
  );
  assert.equal(await prisma.game.count(), 1);
  assert.equal(await prisma.gameOwnership.count(), 0);
});

test("批量预览只读取一次匹配字段，分类结果与逐项分类一致", async () => {
  const game = await prisma.game.create({ data: {
    title: "Batch Existing", developer: "Studio", releaseDate: new Date("2025-01-01"),
    externalLinks: { create: { source: "steam", externalId: "batch-1" } },
    ownerships: { create: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED" } },
  } });
  const snapshots: ImportCandidateSnapshot[] = [
    { source: "steam", externalId: "batch-1", title: game.title, platformHint: "Steam" },
    { source: "steam", externalId: "batch-1", title: game.title, platformHint: "Switch" },
    { source: "steam", externalId: "batch-2", title: game.title, developer: "Studio" },
    { source: "steam", externalId: "batch-3", title: "Completely New" },
  ];
  let reads = 0;
  const counted = prisma.$extends({ query: { game: { async findMany({ args, query }) { reads++; return query(args); } } } });
  const batchService = createGameImportService(counted as unknown as Parameters<typeof createGameImportService>[0]);
  const result = await batchService.classifyMany(snapshots);
  assert.equal(reads, 1);
  assert.deepEqual(result, await Promise.all(snapshots.map(snapshot => service.classify(snapshot))));
});

test("import: ownership destination rejects incompatible platform and carrier", async () => {
  await assert.rejects(
    service.importCandidate({
      destination: "ownership",
      candidateSnapshot: candidate,
      ownershipInput: {
        platform: "Steam",
        mediaFormat: "DISC",
        acquisitionType: "FREE_CLAIM"
      }
    }),
    /不兼容/
  );
  assert.equal(await prisma.game.count(), 0, "事务回滚后不能留下档案");
  assert.equal(await prisma.gameOwnership.count(), 0);
  assert.equal(await prisma.gameExternalLink.count(), 0);
});

test("import rejects the internal collection sentinel as a platform", async () => {
  await assert.rejects(
    service.importCandidate({
      destination: "ownership",
      candidateSnapshot: candidate,
      ownershipInput: {
        platform: "__other__",
        mediaFormat: "DIGITAL",
        acquisitionType: "FREE_CLAIM"
      }
    }),
    /内部筛选标识/
  );
  assert.equal(await prisma.game.count(), 0);
});

// ===== 搜索导入愿望单校验（复审遗漏） =====

test("import wishlist rejects reserved platform before creating any data", async () => {
  await assert.rejects(
    service.importCandidate({
      destination: "wishlist",
      candidateSnapshot: { ...candidate, externalId: "wish-reserved" },
      wishInput: { desiredPlatform: "__other__", priority: "HIGH" }
    }),
    /内部筛选标识/
  );
  await assert.rejects(
    service.importCandidate({
      destination: "wishlist",
      candidateSnapshot: { ...candidate, externalId: "wish-reserved-spaces" },
      wishInput: { desiredPlatform: " __other__ ", priority: "HIGH" }
    }),
    /内部筛选标识/
  );
  assert.equal(await prisma.game.count(), 0);
  assert.equal(await prisma.gameExternalLink.count(), 0);
  assert.equal(await prisma.gameWish.count(), 0);
});

test("import wishlist rejects reserved platform when updating an existing wish without changing data", async () => {
  const game = await prisma.game.create({ data: { title: "Existing Wish Game" } });
  await prisma.gameExternalLink.create({
    data: { gameId: game.id, source: "steam", externalId: "wish-existing" }
  });
  await prisma.gameWish.create({
    data: {
      gameId: game.id,
      desiredPlatform: "Switch",
      priority: "HIGH",
      targetPrice: 200,
      targetCurrency: "CNY",
      notes: "保持原样"
    }
  });

  await assert.rejects(
    service.importCandidate({
      destination: "wishlist",
      candidateSnapshot: { ...candidate, externalId: "wish-existing", title: "Existing Wish Game" },
      wishInput: { desiredPlatform: " __other__ ", priority: "LOW" }
    }),
    /内部筛选标识/
  );

  const wish = await prisma.gameWish.findUniqueOrThrow({ where: { gameId: game.id } });
  assert.equal(wish.desiredPlatform, "Switch");
  assert.equal(wish.priority, "HIGH");
  assert.equal(wish.targetPrice, 200);
  assert.equal(wish.targetCurrency, "CNY");
  assert.equal(wish.notes, "保持原样");
  assert.equal(await prisma.game.count(), 1);
  assert.equal(await prisma.gameExternalLink.count(), 1);
});

test("import wishlist keeps legal, custom, and unspecified platform semantics", async () => {
  const legal = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: { ...candidate, externalId: "wish-legal", title: "Legal Wish Game" },
    wishInput: { desiredPlatform: "Switch", priority: "HIGH", targetPrice: 200, targetCurrency: "CNY" }
  });
  assert.equal(legal.wish?.desiredPlatform, "Switch");
  assert.equal(legal.wish?.priority, "HIGH");

  const custom = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: { ...candidate, externalId: "wish-custom", title: "Custom Wish Game" },
    wishInput: { desiredPlatform: "某平台", priority: "LOW" }
  });
  assert.equal(custom.wish?.desiredPlatform, "某平台");

  const unspecified = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: { ...candidate, externalId: "wish-unspecified", title: "Unspecified Wish Game" }
  });
  assert.equal(unspecified.wish?.desiredPlatform, null);
  assert.equal(unspecified.wish?.priority, "MEDIUM", "新建愿望仍保留默认优先级");
});

test("import wishlist partial update does not overwrite omitted wish fields", async () => {
  const game = await prisma.game.create({ data: { title: "Partial Wish Game" } });
  await prisma.gameExternalLink.create({
    data: { gameId: game.id, source: "steam", externalId: "wish-partial" }
  });
  await prisma.gameWish.create({
    data: {
      gameId: game.id,
      desiredPlatform: "PS5",
      priority: "HIGH",
      targetPrice: 300,
      targetCurrency: "CNY",
      notes: "不要覆盖"
    }
  });

  const updated = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: { ...candidate, externalId: "wish-partial", title: "Partial Wish Game" },
    wishInput: { priority: "LOW" }
  });
  assert.equal(updated.wish?.priority, "LOW");
  assert.equal(updated.wish?.desiredPlatform, "PS5");
  assert.equal(updated.wish?.targetPrice, 300);
  assert.equal(updated.wish?.targetCurrency, "CNY");
  assert.equal(updated.wish?.notes, "不要覆盖");
});

// ===== 搜索导入愿望价格 / 币种部分更新 =====

async function seedWishBaseline(label: string) {
  const game = await prisma.game.create({ data: { title: `价格币种 ${label}` } });
  await prisma.gameExternalLink.create({
    data: { gameId: game.id, source: "steam", externalId: `wish-price-${label}` }
  });
  await prisma.gameWish.create({
    data: {
      gameId: game.id,
      desiredPlatform: "PS5",
      priority: "HIGH",
      targetPrice: 200,
      targetCurrency: "CNY",
      notes: "基准备注"
    }
  });
  return {
    game,
    snapshot: {
      ...candidate,
      externalId: `wish-price-${label}`,
      title: `价格币种 ${label}`
    }
  };
}

test("import wishlist price/currency partial updates merge with the existing wish", async () => {
  const priceOnly = await seedWishBaseline("price");
  const priceResult = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: priceOnly.snapshot,
    wishInput: { targetPrice: 150 }
  });
  assert.equal(priceResult.wish?.targetPrice, 150);
  assert.equal(priceResult.wish?.targetCurrency, "CNY");

  const currencyOnly = await seedWishBaseline("currency");
  const currencyResult = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: currencyOnly.snapshot,
    wishInput: { targetCurrency: "USD" }
  });
  assert.equal(currencyResult.wish?.targetPrice, 200);
  assert.equal(currencyResult.wish?.targetCurrency, "USD");

  const bothCleared = await seedWishBaseline("both-null");
  const clearedResult = await service.importCandidate({
    destination: "wishlist",
    candidateSnapshot: bothCleared.snapshot,
    wishInput: { targetPrice: null, targetCurrency: null }
  });
  assert.equal(clearedResult.wish?.targetPrice, null);
  assert.equal(clearedResult.wish?.targetCurrency, null);
});

test("import wishlist rejects clearing only one side of the price/currency pair", async () => {
  const priceNull = await seedWishBaseline("null-price");
  await assert.rejects(
    service.importCandidate({
      destination: "wishlist",
      candidateSnapshot: priceNull.snapshot,
      wishInput: { targetPrice: null }
    }),
    /同时填写或同时清空/
  );
  const priceNullWish = await prisma.gameWish.findUniqueOrThrow({ where: { gameId: priceNull.game.id } });
  assert.equal(priceNullWish.targetPrice, 200);
  assert.equal(priceNullWish.targetCurrency, "CNY");
  assert.equal(priceNullWish.priority, "HIGH");
  assert.equal(priceNullWish.notes, "基准备注");
  assert.equal(priceNullWish.desiredPlatform, "PS5");

  const currencyNull = await seedWishBaseline("null-currency");
  await assert.rejects(
    service.importCandidate({
      destination: "wishlist",
      candidateSnapshot: currencyNull.snapshot,
      wishInput: { targetCurrency: null }
    }),
    /同时填写或同时清空/
  );
  const currencyNullWish = await prisma.gameWish.findUniqueOrThrow({ where: { gameId: currencyNull.game.id } });
  assert.equal(currencyNullWish.targetPrice, 200);
  assert.equal(currencyNullWish.targetCurrency, "CNY");
});

test("new import wish still requires price and currency together", async () => {
  await assert.rejects(
    service.importCandidate({
      destination: "wishlist",
      candidateSnapshot: { ...candidate, externalId: "wish-new-price", title: "新愿望仅价格" },
      wishInput: { targetPrice: 150 }
    }),
    /同时填写或同时清空/
  );
  await assert.rejects(
    service.importCandidate({
      destination: "wishlist",
      candidateSnapshot: { ...candidate, externalId: "wish-new-currency", title: "新愿望仅币种" },
      wishInput: { targetCurrency: "USD" }
    }),
    /同时填写或同时清空/
  );
  assert.equal(await prisma.game.count(), 0);
  assert.equal(await prisma.gameExternalLink.count(), 0);
  assert.equal(await prisma.gameWish.count(), 0);
});
