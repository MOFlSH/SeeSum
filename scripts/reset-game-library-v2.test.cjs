#!/usr/bin/env node

/**
 * reset-game-library-v2 安全重置脚本测试。
 * 使用临时目录与临时 SQLite 数据库，验证：
 *   - 缺少 --confirm-reset-games 时拒绝执行；
 *   - 备份数据库文件；
 *   - 归档 uploads/games 封面目录；
 *   - 删除并重建游戏相关表；
 *   - IntegrationSetting 行数前后一致。
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");

const { runResetGameLibraryV2 } = require("./reset-game-library-v2.cjs");

const GAME_TABLES = [
  "GameAddOn",
  "GameWish",
  "GameOwnership",
  "GameExternalLink",
  "GameMetadataCache",
  "Game"
];

function makeTempRoot(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-reset-v2-test-"));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function createFixtureDb(dbFile) {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new Database(dbFile);
  db.exec(`
    CREATE TABLE "Game" ("id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL);
    CREATE TABLE "GameOwnership" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL);
    CREATE TABLE "GameAddOn" ("id" TEXT NOT NULL PRIMARY KEY, "ownershipId" TEXT NOT NULL);
    CREATE TABLE "GameWish" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL);
    CREATE TABLE "GameExternalLink" ("id" TEXT NOT NULL PRIMARY KEY, "gameId" TEXT NOT NULL);
    CREATE TABLE "GameMetadataCache" ("id" TEXT NOT NULL PRIMARY KEY, "source" TEXT NOT NULL);
    CREATE TABLE "IntegrationSetting" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "provider" TEXT NOT NULL,
      "key" TEXT NOT NULL,
      "valueEncrypted" TEXT NOT NULL
    );
  `);
  db.exec(`
    INSERT INTO "Game" ("id", "title") VALUES ('g1', 'Test Game');
    INSERT INTO "GameOwnership" ("id", "gameId") VALUES ('o1', 'g1');
    INSERT INTO "GameAddOn" ("id", "ownershipId") VALUES ('a1', 'o1');
    INSERT INTO "GameWish" ("id", "gameId") VALUES ('w1', 'g1');
    INSERT INTO "GameExternalLink" ("id", "gameId") VALUES ('l1', 'g1');
    INSERT INTO "GameMetadataCache" ("id", "source") VALUES ('c1', 'steam');
    INSERT INTO "IntegrationSetting" ("id", "provider", "key", "valueEncrypted")
      VALUES ('i1', 'steam', 'steamWebApiKey', 'encrypted-value');
  `);
  const before = db.prepare(`SELECT COUNT(*) AS n FROM "IntegrationSetting"`).get().n;
  db.close();
  return before;
}

function tableNames(dbFile) {
  const db = new Database(dbFile, { readonly: true });
  const rows = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
    .all();
  db.close();
  return new Set(rows.map((r) => r.name));
}

test("refuses to reset without --confirm-reset-games", (t) => {
  const root = makeTempRoot(t);
  const dbUrl = "file:./data/seesum-test.db";
  const dbFile = path.join(root, "data", "seesum-test.db");
  const integrationBefore = createFixtureDb(dbFile);

  const result = runResetGameLibraryV2({
    dbUrl,
    root,
    argv: [],
    spawnInit: () => {
      throw new Error("spawnInit 不应在缺少确认时被调用");
    }
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "missing-confirm");
  assert.equal(result.backupFile, null);

  const db = new Database(dbFile, { readonly: true });
  const gameCount = db.prepare(`SELECT COUNT(*) AS n FROM "Game"`).get().n;
  const integrationCount = db.prepare(`SELECT COUNT(*) AS n FROM "IntegrationSetting"`).get().n;
  db.close();
  assert.equal(gameCount, 1, "游戏数据必须原样保留");
  assert.equal(integrationCount, integrationBefore);
});

test("creates a database backup before mutation", (t) => {
  const root = makeTempRoot(t);
  const dbUrl = "file:./data/seesum-test.db";
  const dbFile = path.join(root, "data", "seesum-test.db");
  createFixtureDb(dbFile);

  const result = runResetGameLibraryV2({
    dbUrl,
    root,
    argv: ["--confirm-reset-games"],
    spawnInit: () => {}
  });

  assert.equal(result.ok, true);
  assert.ok(result.backupFile, "必须返回备份路径");
  assert.ok(fs.existsSync(result.backupFile), "备份文件必须存在");
  assert.ok(result.backupFile.startsWith(path.join(root, "data", "backups")));
  assert.match(path.basename(result.backupFile), /before-games-v2-\d{8}-\d{6}\.db$/);
});

test("archives the game cover directory when it exists", (t) => {
  const root = makeTempRoot(t);
  const dbUrl = "file:./data/seesum-test.db";
  const dbFile = path.join(root, "data", "seesum-test.db");
  createFixtureDb(dbFile);

  const coversDir = path.join(root, "uploads", "games");
  fs.mkdirSync(coversDir, { recursive: true });
  fs.writeFileSync(path.join(coversDir, "cover.png"), "fake-cover");

  const result = runResetGameLibraryV2({
    dbUrl,
    root,
    argv: ["--confirm-reset-games"],
    spawnInit: () => {}
  });

  assert.ok(result.coverBackup, "必须返回封面备份路径");
  assert.ok(fs.existsSync(result.coverBackup), "封面备份目录必须存在");
  assert.ok(fs.existsSync(path.join(result.coverBackup, "cover.png")));
  assert.equal(fs.existsSync(coversDir), false, "原封面目录应被移动走");
});

test("drops game tables but retains integration settings", (t) => {
  const root = makeTempRoot(t);
  const dbUrl = "file:./data/seesum-test.db";
  const dbFile = path.join(root, "data", "seesum-test.db");
  const integrationBefore = createFixtureDb(dbFile);
  assert.equal(integrationBefore, 1);

  // 注入的 init 不重建表，便于验证 drop 行为本身
  const result = runResetGameLibraryV2({
    dbUrl,
    root,
    argv: ["--confirm-reset-games"],
    spawnInit: () => {}
  });

  assert.equal(result.ok, true);
  assert.equal(result.integrationBefore, 1);
  assert.equal(result.integrationAfter, 1);

  const names = tableNames(dbFile);
  for (const table of GAME_TABLES) {
    assert.equal(names.has(table), false, `${table} 必须被删除`);
  }
  assert.equal(names.has("IntegrationSetting"), true, "IntegrationSetting 必须保留");

  const db = new Database(dbFile, { readonly: true });
  const integrationCount = db.prepare(`SELECT COUNT(*) AS n FROM "IntegrationSetting"`).get().n;
  db.close();
  assert.equal(integrationCount, 1, "IntegrationSetting 行必须原样保留");
});

test("invokes init-db with the same DATABASE_URL after dropping tables", (t) => {
  const root = makeTempRoot(t);
  const dbUrl = "file:./data/seesum-test.db";
  const dbFile = path.join(root, "data", "seesum-test.db");
  createFixtureDb(dbFile);

  const initCalls = [];
  const result = runResetGameLibraryV2({
    dbUrl,
    root,
    argv: ["--confirm-reset-games"],
    spawnInit: (opts) => initCalls.push(opts)
  });

  assert.equal(result.ok, true);
  assert.equal(initCalls.length, 1);
  assert.equal(initCalls[0].dbUrl, dbUrl);
});
