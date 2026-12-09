import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

/**
 * 回归：indienova 搜索候选只有标题、年份和封面。
 * 导入时必须再取一次详情页，否则档案会停在「暂无简介 + 2026/01/01」。
 * 用真实路由 + 真实解析器 + 离线详情页 fixture 覆盖整条导入链路。
 */
const fixturePath = path.join(process.cwd(), "tests", "fixtures", "indienova-game-page.html");
const pageHtml = fs.readFileSync(fixturePath, "utf8");

test("import-candidate 会用 indienova 详情页补齐简介和精确发售日", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-import-enrich-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  process.env.DATABASE_URL = `file:${dbFile}`;

  const requestedUrls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    requestedUrls.push(url);
    if (url.includes("/game/fire-emblem-fortunes-weave")) {
      return new Response(pageHtml, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    }
    // 封面下载等在测试里不需要真实网络
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  try {
    const { POST } = await import("../src/app/api/games/import-candidate/route");
    const response = await POST(
      new Request("http://127.0.0.1/api/games/import-candidate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          destination: "ownership",
          candidateSnapshot: {
            // 与 /api/games/search 返回的 indienova 候选一致：只有年份占位、没有简介
            source: "indienova",
            externalId: "fire-emblem-fortunes-weave",
            title: "火焰纹章：万缕千丝",
            originalTitle: "Fire Emblem: Fortune's Weave",
            releaseDate: "2026-01-01",
            developer: null,
            publisher: null,
            genres: null,
            coverUrl: null
          },
          ownershipInput: {
            platform: "Switch 2",
            mediaFormat: "CARTRIDGE",
            acquisitionType: "PURCHASED",
            paidAmountCny: 328,
            purchaseDate: "2026-09-15"
          }
        })
      })
    );
    const body = await response.json();

    assert.equal(response.status, 201, JSON.stringify(body));
    assert.ok(requestedUrls.some((url) => url.includes("/game/fire-emblem-fortunes-weave")));
    assert.match(body.game.description, /神威法王/);
    assert.equal(String(body.game.releaseDate).slice(0, 10), "2026-09-17");
    assert.equal(body.game.developer, "Intelligent Systems");
    assert.equal(body.game.publisher, "Nintendo");
    assert.equal(body.game.genres, "角色扮演, 模拟, 回合制, 战术");
    assert.equal(body.ownership?.platform, "Switch 2");
  } finally {
    globalThis.fetch = originalFetch;
    const { prisma } = await import("../src/lib/prisma");
    await prisma.$disconnect();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});