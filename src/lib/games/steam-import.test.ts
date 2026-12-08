import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { createGameImportService, type GameImportService } from "./import-service";
import {
  applySteamImport,
  buildSteamImportPreview,
  toSteamPreviewRow,
  type SteamOwnedRawRow
} from "./steam-import";

let tmpRoot: string;
let prisma: PrismaClient;
let importService: GameImportService;

/** 包含时间字段的原始 Steam 行：preview 必须剥离它们 */
const rawRows: SteamOwnedRawRow[] = [
  {
    appid: 1245620,
    name: "Hollow Knight",
    playtime_forever: 4820,
    rtime_last_played: 1710000000,
    img_icon_url: "abc",
    img_logo_url: "logo"
  },
  {
    appid: 367520,
    name: "Hollow Knight",
    playtime_forever: 0,
    rtime_last_played: undefined,
    img_icon_url: "def"
  }
];

before(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-steam-test-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbFile }) });
  importService = createGameImportService(prisma);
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

test("toSteamPreviewRow keeps only appid, title, cover, store URL; serialized output has no time fields", () => {
  const row = toSteamPreviewRow(rawRows[0]!);
  assert.deepEqual(row, {
    appid: 1245620,
    title: "Hollow Knight",
    coverUrl: "https://cdn.akamai.steamstatic.com/steam/apps/1245620/header.jpg",
    storeUrl: "https://store.steampowered.com/app/1245620"
  });

  const serialized = JSON.stringify(row);
  assert.ok(!serialized.includes("playtime"), "预览不得包含 playtime");
  assert.ok(!serialized.includes("rtime"), "预览不得包含 rtime_last_played");
  assert.ok(!serialized.includes("lastPlayed"), "预览不得包含 lastPlayedAt");
  assert.ok(!serialized.includes("img_icon"), "预览不得包含原始图标字段");
});

test("preview classifies rows without writing anything", async () => {
  const preview = await buildSteamImportPreview(rawRows, prisma, importService);

  assert.equal(preview.rows.length, 2);
  assert.equal(preview.counts.NEW_GAME, 2);
  assert.equal(preview.counts.EXACT_OWNERSHIP_EXISTS, 0);
  assert.equal(preview.rows[0]?.klass, "NEW_GAME");
  assert.ok(preview.rows[0]?.coverUrl);
  assert.ok(preview.warnings.length > 0, "应提示 Steam 不提供实际支付金额");

  const gameCount = await prisma.game.count();
  assert.equal(gameCount, 0, "预览不得写入任何数据");
});

test("preview flags existing Steam ownership as EXACT_OWNERSHIP_EXISTS", async () => {
  const game = await prisma.game.create({ data: { title: "Hollow Knight" } });
  await prisma.gameExternalLink.create({ data: { gameId: game.id, source: "steam", externalId: "1245620" } });
  await prisma.gameOwnership.create({
    data: {
      gameId: game.id,
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      ownershipStatus: "ACTIVE",
      paidAmountCny: 36
    }
  });

  const preview = await buildSteamImportPreview(rawRows, prisma, importService);
  // 1245620 强匹配（同 externalId 且 Steam 版本已存在）→ EXACT；367520 无链接弱匹配 → POSSIBLE_DUPLICATE
  assert.equal(preview.counts.EXACT_OWNERSHIP_EXISTS, 1);
  assert.equal(preview.counts.POSSIBLE_DUPLICATE, 1);
  const exactRow = preview.rows.find((row) => row.appid === 1245620);
  assert.equal(exactRow?.klass, "EXACT_OWNERSHIP_EXISTS");
});

test("apply creates catalog, Steam external link, and active digital ownership with null amount", async () => {
  const result = await applySteamImport(
    prisma,
    {
      rows: [
        { appid: 1245620, title: "Hollow Knight" },
        { appid: 367520, title: "Hollow Knight" }
      ]
    }
  );

  assert.equal(result.imported, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.games.length, 2);

  const ownerships = await prisma.gameOwnership.findMany();
  assert.equal(ownerships.length, 2);
  for (const ownership of ownerships) {
    assert.equal(ownership.platform, "Steam");
    assert.equal(ownership.mediaFormat, "DIGITAL");
    assert.equal(ownership.acquisitionType, "PURCHASED");
    assert.equal(ownership.ownershipStatus, "ACTIVE");
    assert.equal(ownership.paidAmountCny, null, "不得虚构价格");
    assert.equal(ownership.purchaseDate, null, "不得虚构购买日期");
  }

  const links = await prisma.gameExternalLink.findMany({ where: { source: "steam" } });
  assert.equal(links.length, 2);
});

test("apply reuses existing catalog and adds only the ownership when link exists", async () => {
  const game = await prisma.game.create({ data: { title: "Hollow Knight" } });
  await prisma.gameExternalLink.create({ data: { gameId: game.id, source: "steam", externalId: "1245620" } });

  const result = await applySteamImport(prisma, { rows: [{ appid: 1245620, title: "Hollow Knight" }] });

  assert.equal(result.imported, 1);
  assert.equal(result.games[0]?.id, game.id, "应复用档案");

  const games = await prisma.game.count();
  assert.equal(games, 1, "不得创建重复档案");
  const ownerships = await prisma.gameOwnership.findMany();
  assert.equal(ownerships.length, 1);
});

test("apply skips rows whose exact Steam ownership already exists", async () => {
  const game = await prisma.game.create({ data: { title: "Hollow Knight" } });
  await prisma.gameExternalLink.create({ data: { gameId: game.id, source: "steam", externalId: "1245620" } });
  await prisma.gameOwnership.create({
    data: {
      gameId: game.id,
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      ownershipStatus: "ACTIVE",
      paidAmountCny: 36
    }
  });

  const result = await applySteamImport(prisma, { rows: [{ appid: 1245620, title: "Hollow Knight" }] });

  assert.equal(result.imported, 0);
  assert.equal(result.skipped, 1);
  const ownerships = await prisma.gameOwnership.count();
  assert.equal(ownerships, 1);
});

test("applying the same Steam selection twice is idempotent", async () => {
  const selection = { rows: [{ appid: 620, title: "Portal 2" }] };
  const first = await applySteamImport(prisma, selection);
  const second = await applySteamImport(prisma, selection);

  assert.equal(first.imported, 1);
  assert.equal(second.imported, 0);
  assert.equal(second.skipped, 1);
  assert.equal(await prisma.gameOwnership.count({ where: { platform: "Steam" } }), 1);
});

test("deduplicates appids in one request and ignores stale client classification", async () => {
  const result = await applySteamImport(prisma, {
    rows: [
      { appid: 730, title: "Counter-Strike 2" },
      { appid: 730, title: "Old Client Preview Title" }
    ]
  });

  assert.equal(result.imported, 1);
  assert.equal(await prisma.gameOwnership.count({ where: { platform: "Steam" } }), 1);
  assert.equal(await prisma.game.count(), 1);
});
