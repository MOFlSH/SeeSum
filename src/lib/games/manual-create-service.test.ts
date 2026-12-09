import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { createManualCreateGameService, type ManualCreateGameService } from "./manual-create-service";

let tmpRoot: string;
let prisma: PrismaClient;
let service: ManualCreateGameService;

before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-manual-create-test-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) });
  service = createManualCreateGameService(prisma);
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

test("manual ownership creation creates catalog and first ownership atomically", async () => {
  const game = await service.create({
    catalog: { title: "Manual Owned" },
    destination: "ownership",
    ownership: {
      platform: "Switch",
      mediaFormat: "CARTRIDGE",
      acquisitionType: "PURCHASED",
      paidAmountCny: 300
    }
  });

  assert.equal(game.title, "Manual Owned");
  assert.equal(game.sortTitle, "Manual Owned");
  assert.equal(game.ownerships.length, 1);
  assert.equal(game.ownerships[0]?.paidAmountCny, 300);
  assert.equal(game.wish, null);
});

test("manual wishlist creation creates catalog and wish atomically", async () => {
  const game = await service.create({
    catalog: { title: "Manual Wish" },
    destination: "wishlist",
    wish: { priority: "HIGH", targetPrice: 200, targetCurrency: "CNY" }
  });

  assert.equal(game.ownerships.length, 0);
  assert.equal(game.wish?.priority, "HIGH");
  assert.equal(game.wish?.targetPrice, 200);
});

test("invalid child input is rejected before a catalog can be created", async () => {
  await assert.rejects(
    service.create({
      catalog: { title: "Should Not Exist" },
      destination: "ownership",
      ownership: { platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED" }
    })
  );
  assert.equal(await prisma.game.count(), 0);
});

test("manual create validates platform and carrier before creating a catalog", async () => {
  await assert.rejects(
    service.create({
      catalog: { title: "Invalid Combination" },
      destination: "ownership",
      ownership: {
        platform: "Steam",
        mediaFormat: "DISC",
        acquisitionType: "FREE_CLAIM"
      }
    }),
    /不兼容/
  );
  assert.equal(await prisma.game.count(), 0, "校验失败时不能留下半成品档案");
});

test("manual create rejects the internal collection sentinel as a platform", async () => {
  await assert.rejects(
    service.create({
      catalog: { title: "Sentinel Platform" },
      destination: "ownership",
      ownership: {
        platform: "__other__",
        mediaFormat: "DIGITAL",
        acquisitionType: "FREE_CLAIM"
      }
    }),
    /内部筛选标识/
  );
  assert.equal(await prisma.game.count(), 0);
});
