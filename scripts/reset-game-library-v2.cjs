#!/usr/bin/env node

/**
 * SeeSum 游戏库 v2 一次性安全重置脚本。
 *
 * 用法:
 *   npm run db:reset:games-v2 -- --confirm-reset-games
 *
 * 行为:
 *   1. 只接受 file: 开头的 SQLite URL。
 *   2. 缺少 --confirm-reset-games 时拒绝执行。
 *   3. 打印源数据库与备份路径。
 *   4. 先复制数据库到 data/backups/<basename>-before-games-v2-<timestamp>.db。
 *   5. 在关闭外键的事务中仅删除游戏相关表
 *      (GameAddOn / GameWish / GameOwnership / GameExternalLink / GameMetadataCache / Game)。
 *   6. 关闭连接后以相同 DATABASE_URL 调用 prisma/init-db.cjs 重建表结构。
 *   7. 存在 uploads/games 时将其移动到 data/backups/game-covers-before-games-v2-<timestamp>。
 *   8. 校验 IntegrationSetting 行数在重置前后一致。
 *
 * 不会触碰: 实物资产、订阅、提醒、分类/标签/位置、IntegrationSetting、加密密钥。
 */

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const Database = require("better-sqlite3");

const ROOT = path.resolve(__dirname, "..");

const GAME_TABLES = [
  "GameAddOnRefund",
  "GameAddOn",
  "GameWish",
  "GameOwnership",
  "GameExternalLink",
  "GameMetadataCache",
  "Game"
];

function timestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

function resolveDbPath(dbUrl, root = ROOT) {
  if (typeof dbUrl !== "string" || !dbUrl.startsWith("file:")) {
    throw new Error("DATABASE_URL 必须是 file: 开头的 SQLite URL");
  }
  return path.resolve(root, dbUrl.replace(/^file:/, ""));
}

function readIntegrationCount(dbFile) {
  const db = new Database(dbFile, { readonly: true });
  try {
    return db.prepare(`SELECT COUNT(*) AS n FROM "IntegrationSetting"`).get().n;
  } finally {
    db.close();
  }
}

function defaultSpawnInit({ dbUrl }) {
  const initScript = path.join(ROOT, "prisma", "init-db.cjs");
  const result = spawnSync(process.execPath, [initScript], {
    env: { ...process.env, DATABASE_URL: dbUrl },
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`prisma/init-db.cjs 重建失败（exit ${result.status}）`);
  }
}

/**
 * 核心重置流程。所有副作用均通过参数注入，便于单元测试。
 *
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   sourceDb?: string,
 *   backupFile?: string | null,
 *   coverBackup?: string | null,
 *   integrationBefore?: number,
 *   integrationAfter?: number
 * }}
 */
function runResetGameLibraryV2({
  dbUrl = process.env.DATABASE_URL,
  argv = process.argv.slice(2),
  root = ROOT,
  spawnInit = defaultSpawnInit,
  moveDirFn = fs.renameSync,
  print = console.log
} = {}) {
  if (!argv.includes("--confirm-reset-games")) {
    print("[SeeSum] 拒绝执行：缺少 --confirm-reset-games 显式确认标志。");
    return { ok: false, reason: "missing-confirm", backupFile: null };
  }

  let dbFile;
  try {
    dbFile = resolveDbPath(dbUrl, root);
  } catch (error) {
    print(`[SeeSum] ${error.message}`);
    return { ok: false, reason: "invalid-url", backupFile: null };
  }

  if (!fs.existsSync(dbFile)) {
    print(`[SeeSum] 数据库不存在：${dbFile}`);
    return { ok: false, reason: "db-not-found", backupFile: null };
  }

  const ts = timestamp();
  const backupDir = path.join(root, "data", "backups");
  const backupFile = path.join(backupDir, `${path.basename(dbFile, ".db")}-before-games-v2-${ts}.db`);
  fs.mkdirSync(backupDir, { recursive: true });
  fs.copyFileSync(dbFile, backupFile);

  print(`[SeeSum] 源数据库：${dbFile}`);
  print(`[SeeSum] 数据库备份：${backupFile}`);

  const integrationBefore = readIntegrationCount(dbFile);

  const db = new Database(dbFile);
  try {
    db.pragma("foreign_keys = OFF");
    db.exec("BEGIN;");
    for (const table of GAME_TABLES) {
      db.exec(`DROP TABLE IF EXISTS "${table}";`);
    }
    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  } finally {
    db.close();
  }

  print("[SeeSum] 已删除游戏业务表，正在重建表结构……");
  spawnInit({ dbUrl });

  let coverBackup = null;
  const coversDir = path.join(root, "uploads", "games");
  if (fs.existsSync(coversDir)) {
    coverBackup = path.join(backupDir, `game-covers-before-games-v2-${ts}`);
    moveDirFn(coversDir, coverBackup);
    print(`[SeeSum] 游戏封面已归档：${coverBackup}`);
  } else {
    print("[SeeSum] 未发现 uploads/games，跳过封面归档。");
  }

  const integrationAfter = readIntegrationCount(dbFile);
  const preserved = integrationBefore === integrationAfter;
  print(
    preserved
      ? `[SeeSum] 集成配置行数保持不变（${integrationBefore}）。重置完成。`
      : `[SeeSum] 警告：IntegrationSetting 行数由 ${integrationBefore} 变为 ${integrationAfter}，请检查备份恢复。`
  );

  return {
    ok: preserved,
    sourceDb: dbFile,
    backupFile,
    coverBackup,
    integrationBefore,
    integrationAfter
  };
}

if (require.main === module) {
  const result = runResetGameLibraryV2();
  process.exitCode = result.ok ? 0 : 1;
}

module.exports = { runResetGameLibraryV2, resolveDbPath, GAME_TABLES };
