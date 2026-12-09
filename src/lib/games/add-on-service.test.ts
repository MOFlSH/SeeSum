import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { createGameAddOnService, type GameAddOnService } from "./add-on-service";

let tmpRoot: string;
let prisma: PrismaClient;
let addOnService: GameAddOnService;

before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-addon-test-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) });
  addOnService = createGameAddOnService(prisma);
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

async function seedGame(title = "Test Game"): Promise<string> {
  const game = await prisma.game.create({ data: { title } });
  return game.id;
}

async function seedOwnership(
  gameId: string,
  overrides: { platform?: string; mediaFormat?: "DIGITAL" | "CARTRIDGE" | "DISC" } = {}
): Promise<string> {
  const ownership = await prisma.gameOwnership.create({
    data: {
      gameId,
      platform: overrides.platform ?? "Steam",
      mediaFormat: overrides.mediaFormat ?? "DIGITAL",
      acquisitionType: "PURCHASED",
      paidAmountCny: 100
    }
  });
  return ownership.id;
}

async function expectGameError(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error) => {
    assert.equal((error as { code: string }).code, code);
    return true;
  });
}

// ===== add-on service =====

test("create adds an ownership-scoped add-on with dual currency fields", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  const addOn = await addOnService.create(gameId, ownershipId, {
    name: "季票",
    type: "SeasonPass",
    originalAmount: 199,
    originalCurrency: "CNY",
    paidAmountCny: 199,
    includeInCost: true
  });
  assert.equal(addOn.ownershipId, ownershipId);
  assert.equal(addOn.name, "季票");
  assert.equal(addOn.originalAmount, 199);
  assert.equal(addOn.paidAmountCny, 199);
});

test("create rejects missing game or ownership with stable codes", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  await expectGameError(
    addOnService.create("missing", ownershipId, { name: "DLC", paidAmountCny: 30 }),
    "GAME_NOT_FOUND"
  );
  await expectGameError(
    addOnService.create(gameId, "missing-ownership", { name: "DLC", paidAmountCny: 30 }),
    "OWNERSHIP_NOT_FOUND"
  );
});

test("add-on cannot be edited through another ownership or another game", async () => {
  const gameA = await seedGame();
  const gameB = await seedGame();
  const ownershipA = await seedOwnership(gameA);
  const ownershipB = await seedOwnership(gameA);
  const addOnId = (
    await addOnService.create(gameA, ownershipA, { name: "DLC", paidAmountCny: 30 })
  ).id;

  await expectGameError(
    addOnService.update(gameB, ownershipA, addOnId, { paidAmountCny: 50 }),
    "OWNERSHIP_NOT_FOUND"
  );
  await expectGameError(
    addOnService.update(gameA, ownershipB, addOnId, { paidAmountCny: 50 }),
    "ADD_ON_NOT_FOUND"
  );
  await expectGameError(
    addOnService.softDelete(gameB, ownershipA, addOnId),
    "OWNERSHIP_NOT_FOUND"
  );
});

test("add-on update changes cost fields", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  const addOnId = (
    await addOnService.create(gameId, ownershipId, { name: "DLC", paidAmountCny: 30 })
  ).id;
  const updated = await addOnService.update(gameId, ownershipId, addOnId, {
    paidAmountCny: 45,
    includeInCost: false
  });
  assert.equal(updated.paidAmountCny, 45);
  assert.equal(updated.includeInCost, false);
});

test("add-on softDelete then restore round-trips", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  const addOnId = (
    await addOnService.create(gameId, ownershipId, { name: "DLC", paidAmountCny: 30 })
  ).id;
  const removed = await addOnService.softDelete(gameId, ownershipId, addOnId);
  assert.ok(removed.deletedAt);
  const restored = await addOnService.restore(gameId, ownershipId, addOnId);
  assert.equal(restored.deletedAt, null);
});

test("included and free content never duplicate the parent payment", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  const pass = await addOnService.create(gameId, ownershipId, { name: "季票", type: "SeasonPass", paidAmountCny: 100 });
  for (const acquisitionType of ["VERSION_INCLUDED", "PASS_INCLUDED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION"]) {
    const row = await addOnService.create(gameId, ownershipId, { name: acquisitionType, acquisitionType, paidAmountCny: 0, ...(acquisitionType === "PASS_INCLUDED" ? { parentAddOnId: pass.id } : {}) });
    assert.equal(row.acquisitionType, acquisitionType);
    assert.equal(row.includeInCost, false);
    await assert.rejects(addOnService.create(gameId, ownershipId, { name: "重复计费", acquisitionType, paidAmountCny: 30 }));
  }
  assert.equal(await prisma.gameAddOn.count(), 6);
});

test("missing and invalid payment never silently becomes zero", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  for (const paidAmountCny of [undefined, null, "", NaN, Infinity, -1]) {
    await assert.rejects(addOnService.create(gameId, ownershipId, { name: "DLC", acquisitionType: "PURCHASED", paidAmountCny }));
  }
  await assert.rejects(addOnService.create(gameId, ownershipId, { name: "DLC", paidAmountCny: 30, purchaseDate: "invalid" }));
  assert.equal(await prisma.gameAddOn.count(), 0);
});

test("legacy edits preserve source and cost exclusion; currency PATCH merges the stored pair", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  const original = await addOnService.create(gameId, ownershipId, { name: "旧 DLC", paidAmountCny: 80, includeInCost: false, originalAmount: 10, originalCurrency: "USD", attachment: "/uploads/receipt.png" });
  const result = await addOnService.update(gameId, ownershipId, original.id, { name: "旧 DLC 改名", originalCurrency: "hkd" });
  assert.equal(result.acquisitionType, null);
  assert.equal(result.paidAmountCny, 80);
  assert.equal(result.includeInCost, false);
  assert.equal(result.originalAmount, 10);
  assert.equal(result.originalCurrency, "HKD");
  assert.equal(result.attachment, "/uploads/receipt.png");
  await assert.rejects(addOnService.update(gameId, ownershipId, original.id, { originalAmount: null }));
});

test("partial updates cannot give included content a payment or silently drop an existing payment", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  const bought = await addOnService.create(gameId, ownershipId, { name: "扩展包", paidAmountCny: 60, acquisitionType: "PURCHASED" });
  await assert.rejects(addOnService.update(gameId, ownershipId, bought.id, { acquisitionType: "VERSION_INCLUDED" }));
  const included = await addOnService.update(gameId, ownershipId, bought.id, { acquisitionType: "VERSION_INCLUDED", paidAmountCny: 0 });
  assert.equal(included.includeInCost, false);
  await assert.rejects(addOnService.update(gameId, ownershipId, bought.id, { paidAmountCny: 30 }));
  const current = await prisma.gameAddOn.findUniqueOrThrow({ where: { id: bought.id } });
  assert.equal(current.paidAmountCny, 0);
});

test("reassigning content is atomic and limited to existing versions of the same game", async () => {
  const gameId = await seedGame();
  const from = await seedOwnership(gameId);
  const to = await seedOwnership(gameId, { platform: "Switch", mediaFormat: "CARTRIDGE" });
  const otherGame = await seedGame("Other Game");
  const foreign = await seedOwnership(otherGame);
  const record = await addOnService.create(gameId, from, { name: "DLC", paidAmountCny: 30 });
  await expectGameError(addOnService.update(gameId, from, record.id, { targetOwnershipId: foreign, name: "不应改名" }), "OWNERSHIP_NOT_FOUND");
  assert.equal((await prisma.gameAddOn.findUniqueOrThrow({ where: { id: record.id } })).name, "DLC");
  const moved = await addOnService.update(gameId, from, record.id, { targetOwnershipId: to });
  assert.equal(moved.ownershipId, to);
  await expectGameError(addOnService.softDelete(gameId, from, record.id), "ADD_ON_NOT_FOUND");
  await addOnService.softDelete(gameId, to, record.id);
  await expectGameError(addOnService.restore(otherGame, foreign, record.id), "ADD_ON_NOT_FOUND");
  assert.equal((await addOnService.restore(gameId, to, record.id)).deletedAt, null);
});

test("detail and list aggregates follow deletion, restoration and version reassignment", async () => {
  const { createGameCatalogService } = await import("./catalog-service");
  const catalog = createGameCatalogService(prisma);
  const gameId = await seedGame();
  const first = await seedOwnership(gameId);
  const second = await seedOwnership(gameId, { platform: "Switch", mediaFormat: "CARTRIDGE" });
  const paid = await addOnService.create(gameId, first, { name: "扩展包", acquisitionType: "PURCHASED", paidAmountCny: 30 });
  await addOnService.create(gameId, first, { name: "附送内容", acquisitionType: "VERSION_INCLUDED", paidAmountCny: 0 });
  await addOnService.create(gameId, first, { name: "排除的内购", paidAmountCny: 50, includeInCost: false });
  assert.equal((await catalog.getById(gameId))?.summary.totalInvested, 230);
  await addOnService.softDelete(gameId, first, paid.id);
  assert.equal((await catalog.getById(gameId))?.summary.totalInvested, 200);
  await addOnService.restore(gameId, first, paid.id);
  await addOnService.update(gameId, first, paid.id, { targetOwnershipId: second });
  const detail = await catalog.getById(gameId);
  assert.equal(detail?.summary.totalInvested, 230);
  assert.equal(detail?.ownerships.find((item) => item.id === first)?.cost.invested, 100);
  assert.equal(detail?.ownerships.find((item) => item.id === second)?.cost.invested, 130);
  const all = await catalog.listPage({ view: "library" }, { page: 1, pageSize: 48 });
  assert.equal(all.summary.currentInvested, 230);
  const scoped = await catalog.listPage({ view: "library", platform: "Switch" }, { page: 1, pageSize: 48 });
  assert.equal(scoped.summary.currentInvested, 130);
  assert.equal(scoped.items[0].ownerships.find((item) => item.id === second)?.addOns[0].acquisitionType, "PURCHASED");
});
