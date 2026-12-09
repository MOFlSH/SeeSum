import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { createGameWishService, type GameWishService } from "./wish-service";

let tmpRoot: string;
let prisma: PrismaClient;
let wishService: GameWishService;

before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-wish-test-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) });
  wishService = createGameWishService(prisma);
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

// ===== wish service =====

test("upsert creates a wish for an existing game", async () => {
  const gameId = await seedGame();
  const wish = await wishService.upsert(gameId, { priority: "HIGH", targetPrice: 350, targetCurrency: "CNY" });
  assert.equal(wish.gameId, gameId);
  assert.equal(wish.priority, "HIGH");
  assert.equal(wish.targetPrice, 350);
  assert.equal(wish.desiredPlatform, null);
});

test("upsert updates the single wish in place", async () => {
  const gameId = await seedGame();
  await wishService.upsert(gameId, { priority: "LOW", notes: "不急" });
  const updated = await wishService.upsert(gameId, { priority: "HIGH", desiredPlatform: "Switch" });
  assert.equal(updated.priority, "HIGH");
  assert.equal(updated.desiredPlatform, "Switch");
  assert.equal(updated.notes, "不急", "upsert 更新时保留未提供的字段");
  const count = await prisma.gameWish.count({ where: { gameId } });
  assert.equal(count, 1);
});

test("upsert rejects a missing game with GAME_NOT_FOUND", async () => {
  await expectGameError(wishService.upsert("missing", { priority: "MEDIUM" }), "GAME_NOT_FOUND");
});

test("remove deletes the wish", async () => {
  const gameId = await seedGame();
  await wishService.upsert(gameId, { priority: "MEDIUM" });
  const result = await wishService.remove(gameId);
  assert.equal(result, true);
  assert.equal(await prisma.gameWish.count({ where: { gameId } }), 0);
});

test("acquire creates an ownership with target price snapshot and removes the wish", async () => {
  const gameId = await seedGame();
  await wishService.upsert(gameId, { priority: "HIGH", targetPrice: 299, targetCurrency: "CNY" });

  const { game, ownership } = await wishService.acquire(gameId, {
    platform: "Switch",
    mediaFormat: "CARTRIDGE",
    acquisitionType: "PURCHASED",
    paidAmountCny: 320
  });

  assert.equal(ownership.gameId, gameId);
  assert.equal(ownership.ownershipStatus, "ACTIVE");
  assert.equal(ownership.paidAmountCny, 320);
  assert.equal(ownership.wishTargetPriceSnapshot, 299, "目标价快照必须复制到持有版本");
  assert.equal(ownership.wishTargetCurrencySnapshot, "CNY");
  assert.equal(game.id, gameId);
  assert.equal(game.wish, null, "转换后愿望信息必须删除");
  assert.equal(await prisma.gameWish.count({ where: { gameId } }), 0);
  assert.equal(await prisma.gameOwnership.count({ where: { gameId } }), 1);
});

test("acquire without a wish still creates an ownership with null snapshot", async () => {
  const gameId = await seedGame();
  const { ownership } = await wishService.acquire(gameId, {
    platform: "Steam",
    mediaFormat: "DIGITAL",
    acquisitionType: "PURCHASED",
    paidAmountCny: 68
  });
  assert.equal(ownership.wishTargetPriceSnapshot, null);
});

test("acquire rolls back ownership creation when wish deletion fails", async () => {
  const gameId = await seedGame();
  await wishService.upsert(gameId, { priority: "HIGH", targetPrice: 250, targetCurrency: "CNY" });

  // 注入一个在事务内删除 wish 时抛错的数据库，验证整个事务回滚
  const failingDb = {
    ...prisma,
    $transaction: (fn: (tx: unknown) => Promise<unknown>) =>
      prisma.$transaction((tx: any) =>
        fn(
          new Proxy(tx, {
            get(target, prop, receiver) {
              if (prop === "gameWish") {
                return new Proxy(Reflect.get(target, prop, receiver), {
                  get(wishTarget, wishProp, wishReceiver) {
                    if (wishProp === "delete") {
                      return async () => {
                        throw new Error("injected wish delete failure");
                      };
                    }
                    return Reflect.get(wishTarget, wishProp, wishReceiver);
                  }
                });
              }
              return Reflect.get(target, prop, receiver);
            }
          })
        )
      )
  } as unknown as Parameters<typeof createGameWishService>[0];
  const failingWishService = createGameWishService(failingDb);

  await assert.rejects(
    failingWishService.acquire(gameId, {
      platform: "Switch",
      mediaFormat: "CARTRIDGE",
      acquisitionType: "PURCHASED",
      paidAmountCny: 300
    }),
    /injected wish delete failure/
  );

  assert.equal(await prisma.gameOwnership.count({ where: { gameId } }), 0, "持有版本必须回滚");
  assert.equal(await prisma.gameWish.count({ where: { gameId } }), 1, "愿望信息必须保留");
});

test("acquire rejects a missing game", async () => {
  await expectGameError(
    wishService.acquire("missing", {
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      paidAmountCny: 68
    }),
    "GAME_NOT_FOUND"
  );
});


test("acquire rejects incompatible platform and carrier combinations", async () => {
  const gameId = await seedGame();
  await wishService.upsert(gameId, { priority: "HIGH", targetPrice: 200, targetCurrency: "CNY" });

  await assert.rejects(
    wishService.acquire(gameId, {
      platform: "Steam",
      mediaFormat: "DISC",
      acquisitionType: "PURCHASED",
      paidAmountCny: 100
    }),
    /不兼容/
  );
  assert.equal(await prisma.gameOwnership.count({ where: { gameId } }), 0);
  assert.equal(await prisma.gameWish.count({ where: { gameId } }), 1, "失败时愿望保持原样");
});

test("wish upsert rejects the internal collection sentinel", async () => {
  const gameId = await seedGame();
  await assert.rejects(
    wishService.upsert(gameId, { desiredPlatform: " __other__ ", priority: "MEDIUM" }),
    /内部筛选标识/
  );
  assert.equal(await prisma.gameWish.count({ where: { gameId } }), 0);
});

test("wish upsert preserves historical raw desiredPlatform when only other fields change", async () => {
  const gameId = await seedGame();
  await prisma.gameWish.create({
    data: { gameId, desiredPlatform: " steam ", priority: "HIGH" }
  });
  const updated = await wishService.upsert(gameId, {
    desiredPlatform: "steam",
    priority: "HIGH",
    notes: "只改备注"
  });
  assert.equal(updated.notes, "只改备注");
  assert.equal(updated.desiredPlatform, " steam ", "相同平台的大小写 / 空格写法不被改写");
  const row = await prisma.gameWish.findUniqueOrThrow({ where: { gameId } });
  assert.equal(row.desiredPlatform, " steam ");
});
