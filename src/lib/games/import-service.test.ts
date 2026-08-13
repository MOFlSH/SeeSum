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
