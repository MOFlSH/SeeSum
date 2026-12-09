import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { createGameOwnershipService, type GameOwnershipService } from "./ownership-service";
import { gameError } from "./errors";

let tmpRoot: string;
let prisma: PrismaClient;
let service: GameOwnershipService;

before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-ownership-test-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) });
  service = createGameOwnershipService(prisma);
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
  overrides: {
    platform?: string;
    mediaFormat?: "DIGITAL" | "CARTRIDGE" | "DISC";
    acquisitionType?: "PURCHASED" | "FREE_CLAIM" | "GIFT" | "SUBSCRIPTION" | "BORROWED";
    paidAmountCny?: number;
    purchaseDate?: Date | null;
  } = {}
): Promise<string> {
  const ownership = await prisma.gameOwnership.create({
    data: {
      gameId,
      platform: overrides.platform ?? "Switch",
      mediaFormat: overrides.mediaFormat ?? "CARTRIDGE",
      acquisitionType: overrides.acquisitionType ?? "PURCHASED",
      paidAmountCny: overrides.paidAmountCny ?? 300,
      purchaseDate: overrides.purchaseDate ?? new Date("2025-01-01T00:00:00.000Z")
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

test("create adds an ownership under an existing game", async () => {
  const gameId = await seedGame();
  const dto = await service.create(gameId, {
    platform: "Steam",
    mediaFormat: "DIGITAL",
    acquisitionType: "PURCHASED",
    paidAmountCny: 68,
    purchaseDate: "2026-03-01"
  });
  assert.equal(dto.gameId, gameId);
  assert.equal(dto.ownershipStatus, "ACTIVE");
  assert.equal(dto.platform, "Steam");
  assert.equal(dto.paidAmountCny, 68);
  assert.equal(dto.cost.invested, 68);
});

test("create rejects a missing game with GAME_NOT_FOUND", async () => {
  await expectGameError(
    service.create("missing-game", {
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "FREE_CLAIM"
    }),
    "GAME_NOT_FOUND"
  );
});

test("purchased cartridge sells successfully", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { mediaFormat: "CARTRIDGE", paidAmountCny: 350 });
  const dto = await service.sell(gameId, ownershipId, {
    soldAmountCny: 200,
    soldDate: "2026-05-01",
    soldChannel: "闲鱼"
  });
  assert.equal(dto.ownershipStatus, "SOLD");
  assert.equal(dto.soldAmountCny, 200);
  assert.equal(dto.soldChannel, "闲鱼");
  assert.equal(dto.cost.recovered, 200);
  assert.equal(dto.cost.realCost, 150);
});

test("digital purchase cannot sell", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { mediaFormat: "DIGITAL" });
  await expectGameError(
    service.sell(gameId, ownershipId, { soldAmountCny: 100 }),
    "OWNERSHIP_NOT_SELLABLE"
  );
});

test("gift cannot sell", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { acquisitionType: "GIFT", mediaFormat: "DISC" });
  await expectGameError(
    service.sell(gameId, ownershipId, { soldAmountCny: 100 }),
    "OWNERSHIP_NOT_SELLABLE"
  );
});

test("borrowed item can only become RETURNED", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { acquisitionType: "BORROWED" });
  await expectGameError(
    service.sell(gameId, ownershipId, { soldAmountCny: 100 }),
    "OWNERSHIP_NOT_SELLABLE"
  );
  const returned = await service.returnBorrowed(gameId, ownershipId);
  assert.equal(returned.ownershipStatus, "RETURNED");
  await expectGameError(service.returnBorrowed(gameId, ownershipId), "OWNERSHIP_NOT_ACTIVE");
});

test("subscription item can only become ACCESS_ENDED", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { acquisitionType: "SUBSCRIPTION" });
  await expectGameError(
    service.sell(gameId, ownershipId, { soldAmountCny: 100 }),
    "OWNERSHIP_NOT_SELLABLE"
  );
  const ended = await service.endSubscriptionAccess(gameId, ownershipId);
  assert.equal(ended.ownershipStatus, "ACCESS_ENDED");
});

test("sale date before purchase date fails", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, {
    mediaFormat: "CARTRIDGE",
    purchaseDate: new Date("2026-03-01T00:00:00.000Z")
  });
  await expectGameError(
    service.sell(gameId, ownershipId, { soldAmountCny: 100, soldDate: "2026-02-01" }),
    "INVALID_INPUT"
  );
});

test("second sale fails", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { mediaFormat: "CARTRIDGE" });
  await service.sell(gameId, ownershipId, { soldAmountCny: 200, soldDate: "2026-05-01" });
  await expectGameError(
    service.sell(gameId, ownershipId, { soldAmountCny: 100, soldDate: "2026-06-01" }),
    "OWNERSHIP_NOT_ACTIVE"
  );
});

test("action with mismatched gameId and ownership ID returns not found", async () => {
  const gameA = await seedGame();
  const gameB = await seedGame();
  const ownershipId = await seedOwnership(gameA, { mediaFormat: "CARTRIDGE" });
  await expectGameError(service.sell(gameB, ownershipId, { soldAmountCny: 100 }), "OWNERSHIP_NOT_FOUND");
});

test("update changes purchase-side fields without touching lifecycle status", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { mediaFormat: "CARTRIDGE", paidAmountCny: 300 });
  const dto = await service.update(gameId, ownershipId, { paidAmountCny: 320, store: "拼多多" });
  assert.equal(dto.paidAmountCny, 320);
  assert.equal(dto.store, "拼多多");
  assert.equal(dto.ownershipStatus, "ACTIVE");
});

test("update rejects ownership from another game", async () => {
  const gameA = await seedGame();
  const gameB = await seedGame();
  const ownershipId = await seedOwnership(gameA);
  await expectGameError(service.update(gameB, ownershipId, { store: "X" }), "OWNERSHIP_NOT_FOUND");
});

test("softDelete then restore round-trips an ownership", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId);
  const removed = await service.softDelete(gameId, ownershipId);
  assert.ok(removed.deletedAt);
  await expectGameError(service.softDelete(gameId, ownershipId), "OWNERSHIP_NOT_FOUND");
  const restored = await service.restore(gameId, ownershipId);
  assert.equal(restored.deletedAt, null);
});

test("sell with missing ownership returns OWNERSHIP_NOT_FOUND", async () => {
  const gameId = await seedGame();
  await expectGameError(service.sell(gameId, "nope", { soldAmountCny: 1 }), "OWNERSHIP_NOT_FOUND");
});

test("ownership create keeps sold amount null and default ACTIVE", async () => {
  const gameId = await seedGame();
  const dto = await service.create(gameId, {
    platform: "Steam",
    mediaFormat: "DIGITAL",
    acquisitionType: "FREE_CLAIM"
  });
  assert.equal(dto.paidAmountCny, 0);
  assert.equal(dto.soldAmountCny, null);
  assert.equal(dto.ownershipStatus, "ACTIVE");
});

test("gameError factory carries stable codes", () => {
  assert.equal(gameError("OWNERSHIP_STATE_CONFLICT").status, 409);
  assert.equal(gameError("OWNERSHIP_NOT_FOUND").status, 404);
});

test("create rejects incompatible platform and carrier combinations", async () => {
  const gameId = await seedGame();
  await assert.rejects(
    service.create(gameId, {
      platform: "Steam",
      mediaFormat: "DISC",
      acquisitionType: "FREE_CLAIM"
    }),
    /不兼容/
  );
  await assert.rejects(
    service.create(gameId, {
      platform: "PS5",
      mediaFormat: "CARTRIDGE",
      acquisitionType: "FREE_CLAIM"
    }),
    /不兼容/
  );
  assert.equal(await prisma.gameOwnership.count({ where: { gameId } }), 0);
});

test("update preserves an unchanged historical platform + carrier combination", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { platform: "Steam", mediaFormat: "DISC" });

  const updated = await service.update(gameId, ownershipId, {
    editionName: "历史标准版",
    store: "旧商店"
  });
  assert.equal(updated.platform, "Steam");
  assert.equal(updated.mediaFormat, "DISC", "未改变平台与载体时保留历史组合");
  assert.equal(updated.editionName, "历史标准版");
});

test("update rejects a changed combination that violates platform rules", async () => {
  const gameId = await seedGame();
  const ownershipId = await seedOwnership(gameId, { platform: "Steam", mediaFormat: "DISC" });

  await expectGameError(
    service.update(gameId, ownershipId, { mediaFormat: "CARTRIDGE" }),
    "INVALID_INPUT"
  );
  await expectGameError(
    service.update(gameId, ownershipId, { platform: "Switch" }),
    "INVALID_INPUT"
  );

  const updated = await service.update(gameId, ownershipId, { platform: "Switch", mediaFormat: "CARTRIDGE" });
  assert.equal(updated.platform, "Switch");
  assert.equal(updated.mediaFormat, "CARTRIDGE");
});

test("service rejects the internal collection sentinel as a platform", async () => {
  const gameId = await seedGame();
  await assert.rejects(
    service.create(gameId, {
      platform: "__other__",
      mediaFormat: "DIGITAL",
      acquisitionType: "FREE_CLAIM"
    }),
    /内部筛选标识/
  );
  assert.equal(await prisma.gameOwnership.count({ where: { gameId } }), 0);
});

test("editing other fields preserves exact historical raw platform values", async () => {
  const gameId = await seedGame();
  const cases = [
    { platform: " steam ", mediaFormat: "DIGITAL" as const, payloadPlatform: "steam" },
    { platform: "Nintendo Switch", mediaFormat: "CARTRIDGE" as const, payloadPlatform: "Nintendo Switch" },
    { platform: " 某平台 ", mediaFormat: "DIGITAL" as const, payloadPlatform: "某平台" }
  ];
  for (const [index, item] of cases.entries()) {
    const created = await prisma.gameOwnership.create({
      data: {
        gameId,
        platform: item.platform,
        mediaFormat: item.mediaFormat,
        acquisitionType: "PURCHASED",
        paidAmountCny: 10 + index
      }
    });
    const updated = await service.update(gameId, created.id, {
      platform: item.payloadPlatform,
      mediaFormat: item.mediaFormat,
      editionName: `历史版 ${index}`
    });
    assert.equal(updated.editionName, `历史版 ${index}`);
    const row = await prisma.gameOwnership.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(row.platform, item.platform, "只改其他字段时保留原始平台值");
  }
});
