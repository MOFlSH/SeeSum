import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * 隔离 SQLite 数据库：每个测试文件一套，绝不触碰真实业务库。
 *
 * DATABASE_URL 必须在使用 src/lib/prisma 之前设置，因此调用方要把它放在 before() 里，
 * 再用动态 import 加载被测模块（静态 import 会提前创建 Prisma 单例并绑定默认数据库）。
 */
export function prepareIsolatedDatabase(prefix: string) {
  const directory = mkdtempSync(path.join(tmpdir(), `seesum-${prefix}-`));
  const file = path.join(directory, "test.db");
  const databaseUrl = `file:${file}`;
  process.env.DATABASE_URL = databaseUrl;
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: "pipe" });
  return {
    file,
    directory,
    cleanup: () => rmSync(directory, { recursive: true, force: true })
  };
}
