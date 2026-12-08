import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { getTimelinePage, getTimelineOptions, parseTimelineFilters } from "../src/lib/timeline-service";
import { dailyCost } from "../src/lib/format";

let db: PrismaClient;
let directory: string;
before(async () => {
  directory = mkdtempSync(path.join(tmpdir(), "seesum-timeline-"));
  const file = path.join(directory, "test.db");
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: { ...process.env, DATABASE_URL: `file:${file}` }, stdio: "pipe" });
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: file }) });
  await db.asset.createMany({ data: Array.from({ length: 100 }, (_, i) => ({
    id: `asset-${i}`, assetCode: `A${i}`, name: `Asset ${i}`, price: 100,
    purchaseDate: new Date(2026, 2, i % 20 + 1, 12), status: i % 4 === 0 ? "SOLD" as const : "ACTIVE" as const,
    soldDate: i % 4 === 0 ? new Date(2026, 2, i % 20 + 3, 16) : null,
  })) });
  await db.asset.create({ data: { id: "undated", assetCode: "U", name: "Undated", status: "LOST" } });
  await db.asset.create({ data: { id: "late", assetCode: "L", name: "Late date", purchaseDate: new Date(2026, 2, 31, 23, 59, 59) } });
  await db.asset.create({ data: { id: "deleted", assetCode: "D", name: "Deleted", purchaseDate: new Date(), deletedAt: new Date() } });
  await db.addOn.create({ data: { assetId: "asset-1", name: "Case", amount: 20, includeInCost: true } });
  await db.maintenanceRecord.create({ data: { assetId: "asset-1", type: "repair", date: new Date(2026, 2, 5), cost: 30, includeInCost: true } });
  await db.game.create({ data: { id: "game", title: "Game", ownerships: { create: [
    { id: "steam", platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", purchaseDate: new Date(2026, 2, 20), paidAmountCny: 50,
      addOns: { create: { id: "dlc", name: "DLC", paidAmountCny: 10, purchaseDate: new Date(2026, 2, 21) } } },
    { id: "switch", platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", purchaseDate: new Date(2026, 2, 22), ownershipStatus: "SOLD", soldDate: new Date(2026, 2, 23) },
  ] } } });
});
after(async () => { await db?.$disconnect(); rmSync(directory, { recursive: true, force: true }); });
const flatten = (result: Awaited<ReturnType<typeof getTimelinePage>>) => result.groups.flatMap(group => group.events);

test("混合事件分页完整且无重复，升序降序都把无日期事件放在末尾", async () => {
  for (const sort of ["asc", "desc"]) {
    const filters = parseTimelineFilters({ sort });
    const all = [];
    for (let page = 1; page <= 3; page++) {
      const result = await getTimelinePage({ ...filters, page }, db);
      assert.equal(result.total, 131); // 100 购入 + 25 卖出 + 1 未知日期丢失 + 1 当日末购入 + 4 游戏事件
      assert.ok(flatten(result).length <= 48);
      all.push(...flatten(result));
    }
    assert.equal(all.length, 131);
    assert.equal(new Set(all.map(event => event.id)).size, 131);
    assert.equal(all.at(-1)?.id, "undated:lost");
    const dated = all.filter(event => event.dateKey).map(event => event.dateKey!);
    assert.deepEqual(dated, [...dated].sort((a, b) => sort === "asc" ? a.localeCompare(b) : b.localeCompare(a)));
  }
});

test("日期、事件类型与游戏平台过滤在读取时生效，结束日期覆盖整天", async () => {
  const late = await getTimelinePage(parseTimelineFilters({ start: "2026-03-31", end: "2026-03-31" }), db);
  assert.deepEqual(flatten(late).map(event => event.id), ["late:purchase"]);
  const steam = await getTimelinePage(parseTimelineFilters({ platform: "Steam", type: "gameAcquired" }), db);
  assert.deepEqual(flatten(steam).map(event => event.id), ["steam:gameAcquired"]);
  const dlc = await getTimelinePage(parseTimelineFilters({ platform: "Switch", type: "gameAddOnPurchased" }), db);
  assert.equal(dlc.total, 0);
  const missingDate = await getTimelinePage(parseTimelineFilters({ type: "lost", start: "2026-03-01" }), db);
  assert.equal(missingDate.total, 0);
});

test("首屏索引限量，实体读取不超过当前页，日均成本包含附加项和维护", async () => {
  let detailRows = 0;
  const counted = db.$extends({ query: { asset: { async findMany({ args, query }) {
    if (!args.select?.name) assert.ok(args.take && args.take <= 48);
    const rows = await query(args);
    if (args.select?.name) detailRows += rows.length;
    return rows;
  } } } });
  await getTimelinePage(parseTimelineFilters({}), counted as unknown as PrismaClient);
  assert.ok(detailRows <= 48);
  const result = await getTimelinePage(parseTimelineFilters({ search: "Asset 1", type: "purchase" }), db);
  const event = flatten(result).find(event => event.id === "asset-1:purchase");
  assert.ok(event && "asset" in event);
  assert.equal(dailyCost(event.asset), dailyCost({ ...event.asset, costTotals: undefined, addOns: [{ amount: 20, includeInCost: true }], maintenanceRecords: [{ cost: 30, includeInCost: true }] }));
});

test("越界页码收敛到末页，非法日期不进入数据库查询", async () => {
  const parsed = parseTimelineFilters({ page: "-1", start: "2026-02-30", end: "not-a-date", type: "invalid" });
  assert.equal(parsed.page, 1);
  assert.equal(parsed.start, "");
  assert.equal(parsed.end, "");
  assert.equal(parsed.type, "all");
  const result = await getTimelinePage({ ...parsed, page: 999 }, db);
  assert.equal(result.page, 3);
  assert.equal(flatten(result).length, 35);
  const options = await getTimelineOptions(db);
  assert.deepEqual(options.platforms, ["Steam", "Switch"]);
});
