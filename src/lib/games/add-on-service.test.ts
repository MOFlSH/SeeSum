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
