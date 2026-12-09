import assert from "node:assert/strict";
import test, { before, beforeEach, after } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { createGameAddOnService } from "./add-on-service";
import { createGameAddOnRefundService } from "./add-on-refund-service";
import { createGameCatalogService } from "./catalog-service";
import { addOnAccess } from "./add-on-access";
import { loadGameAddOnExpiryFacts } from "./add-on-expiry";
import { buildGameStatistics } from "@/lib/statistics/game-statistics";
import { buildBuckets } from "@/lib/statistics/range";
import type { StatisticsFilters } from "@/lib/statistics/types";
import { getTimelinePage, parseTimelineFilters } from "@/lib/timeline-service";
import { buildReminderCenterItems } from "@/lib/reminder-center";
import { buildDashboardRecentItems } from "@/lib/dashboard-recent-items";

let root: string;
let db: PrismaClient;
before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-dlc-lifecycle-"));
  const file = path.join(root, "test.db");
  execFileSync(process.execPath, [path.resolve("prisma/init-db.cjs")], { env: { ...process.env, DATABASE_URL: `file:${file}` }, stdio: "pipe" });
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: file }) });
});
beforeEach(async () => { await db.gameAddOnRefund.deleteMany(); await db.gameAddOn.deleteMany(); await db.gameOwnership.deleteMany(); await db.game.deleteMany(); });
after(async () => { await db?.$disconnect(); fs.rmSync(root, { recursive: true, force: true }); });

async function setup() {
  const game = await db.game.create({ data: { title: "DLC Lifecycle" } });
  const owner = await db.gameOwnership.create({ data: { gameId: game.id, platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 100, purchaseDate: new Date("2026-01-01") } });
  return { game, owner, content: createGameAddOnService(db), refunds: createGameAddOnRefundService(db), catalog: createGameCatalogService(db) };
}

test("partial refunds retain gross spend, reduce real cost and follow refund dates in trends and lists", async () => {
  const { game, owner, content, refunds, catalog } = await setup();
  const addon = await content.create(game.id, owner.id, { name: "扩展包", paidAmountCny: 100, purchaseDate: "2026-01-02", accessStatus: "AVAILABLE" });
  await refunds.create(game.id, owner.id, addon.id, { amountCny: 20, refundedAt: "2026-02-01" });
  await refunds.create(game.id, owner.id, addon.id, { amountCny: 30, refundedAt: "2026-03-01" });
  const detail = await catalog.getById(game.id);
  assert.equal(detail?.summary.totalInvested, 200); assert.equal(detail?.summary.recovered, 50); assert.equal(detail?.summary.realCost, 150);
  const list = await catalog.listPage({ view: "library" }, { page: 1, pageSize: 48 });
  assert.equal(list.items[0].summary.recovered, 50); assert.equal(list.summary.yearSpend, 150);
  const filters: StatisticsFilters = { scope: "games", preset: "custom", from: new Date("2026-02-01"), to: new Date("2026-03-31"), comparison: "none" };
  const report = buildGameStatistics({ games: await db.game.findMany(), ownerships: await db.gameOwnership.findMany(), addOns: await db.gameAddOn.findMany({ include: { refunds: { where: { deletedAt: null } } } }), wishes: [], filters, buckets: buildBuckets(filters), now: new Date("2026-03-31") });
  assert.equal(report.metrics.find((item) => item.key === "period-net-spend")?.value, -50);
  assert.equal(report.metrics.find((item) => item.key === "real-cost")?.value, 150);
  assert.equal(report.trends["cash-flow"].reduce((sum, row) => sum + row.values.recovery, 0), 50);
  const timeline = await getTimelinePage(parseTimelineFilters({ type: "gameAddOnRefunded" }), db);
  assert.equal(timeline.total, 2);
  assert.equal(timeline.groups.flatMap((group) => group.events).length, 2);
  assert.ok(timeline.groups.flatMap((group) => group.events).every((item) => item.type === "gameAddOnRefunded"));
});

test("refund capacity, dates and ownership boundaries are enforced transactionally", async () => {
  const { game, owner, content, refunds } = await setup();
  const addon = await content.create(game.id, owner.id, { name: "扩展包", paidAmountCny: 100, purchaseDate: "2026-01-02" });
  const first = await refunds.create(game.id, owner.id, addon.id, { amountCny: 60, refundedAt: "2026-02-01" });
  for (const input of [{ amountCny: 41, refundedAt: "2026-02-01" }, { amountCny: 1, refundedAt: "2099-01-01" }, { amountCny: 1, refundedAt: "2026-01-01" }, { amountCny: 0, refundedAt: "2026-02-01" }, { amountCny: 0.001, refundedAt: "2026-02-01" }]) await assert.rejects(refunds.create(game.id, owner.id, addon.id, input));
  await assert.rejects(refunds.create("another-game", owner.id, addon.id, { amountCny: 1, refundedAt: "2026-02-01" }));
  await assert.rejects(content.update(game.id, owner.id, addon.id, { paidAmountCny: 50 }));
  await assert.rejects(content.update(game.id, owner.id, addon.id, { purchaseDate: "2026-04-01" }));
  await refunds.update(game.id, owner.id, addon.id, first.id, { amountCny: 100, refundedAt: "2026-02-01", endsAccess: true });
  assert.equal(await db.gameAddOnRefund.count(), 1);
  assert.equal((await db.gameAddOn.findUniqueOrThrow({ where: { id: addon.id } })).paidAmountCny, 100);
});

test("refund removal and undo restore costs and derived access without changing the purchase", async () => {
  const { game, owner, content, refunds, catalog } = await setup();
  const addon = await content.create(game.id, owner.id, { name: "扩展包", paidAmountCny: 100, accessStatus: "AVAILABLE" });
  const row = await refunds.create(game.id, owner.id, addon.id, { amountCny: 100, refundedAt: "2026-02-01", endsAccess: true });
  let current = (await catalog.getById(game.id))!.ownerships[0].addOns[0];
  assert.equal(addOnAccess(current).state, "ended");
  await refunds.remove(game.id, owner.id, addon.id, row.id);
  current = (await catalog.getById(game.id))!.ownerships[0].addOns[0];
  assert.equal(addOnAccess(current).state, "available");
  assert.equal((await catalog.getById(game.id))!.summary.realCost, 200);
  await refunds.restore(game.id, owner.id, addon.id, row.id);
  assert.equal((await catalog.getById(game.id))!.summary.realCost, 100);
  await refunds.remove(game.id, owner.id, addon.id, row.id);
  await refunds.create(game.id, owner.id, addon.id, { amountCny: 1, refundedAt: "2026-02-02" });
  await assert.rejects(refunds.restore(game.id, owner.id, addon.id, row.id));
});

test("free content cannot receive refunds; excluded payments and refunds stay out of totals", async () => {
  const { game, owner, content, refunds, catalog } = await setup();
  const free = await content.create(game.id, owner.id, { name: "获赠", acquisitionType: "GIFT", paidAmountCny: 0 });
  await assert.rejects(refunds.create(game.id, owner.id, free.id, { amountCny: 1, refundedAt: "2026-02-01" }));
  const excluded = await content.create(game.id, owner.id, { name: "不计入", paidAmountCny: 30, includeInCost: false });
  await refunds.create(game.id, owner.id, excluded.id, { amountCny: 20, refundedAt: "2026-02-01" });
  const detail = (await catalog.getById(game.id))!;
  assert.equal(detail.summary.totalInvested, 100); assert.equal(detail.summary.recovered, 0); assert.equal(detail.summary.realCost, 100);
});

test("season pass links stay in one version, reject cycles and move as a bundle", async () => {
  const { game, owner, content } = await setup();
  const second = await db.gameOwnership.create({ data: { gameId: game.id, platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "FREE_CLAIM" } });
  const pass = await content.create(game.id, owner.id, { name: "季票", type: "SeasonPass", paidAmountCny: 80, accessStatus: "AVAILABLE" });
  const child = await content.create(game.id, owner.id, { name: "章节", acquisitionType: "PASS_INCLUDED", parentAddOnId: pass.id, paidAmountCny: 0 });
  await assert.rejects(content.create(game.id, second.id, { name: "错误平台", acquisitionType: "PASS_INCLUDED", parentAddOnId: pass.id, paidAmountCny: 0 }));
  await assert.rejects(content.update(game.id, owner.id, pass.id, { parentAddOnId: pass.id, acquisitionType: "PASS_INCLUDED", paidAmountCny: 0 }));
  await assert.rejects(content.update(game.id, owner.id, pass.id, { type: "DLC" }));
  await assert.rejects(content.softDelete(game.id, owner.id, pass.id));
  await assert.rejects(content.update(game.id, owner.id, child.id, { targetOwnershipId: second.id }));
  await content.update(game.id, owner.id, pass.id, { targetOwnershipId: second.id });
  assert.equal((await db.gameAddOn.findUniqueOrThrow({ where: { id: child.id } })).ownershipId, second.id);
  await content.softDelete(game.id, second.id, child.id); await content.softDelete(game.id, second.id, pass.id);
  await assert.rejects(content.restore(game.id, second.id, child.id));
  await content.restore(game.id, second.id, pass.id); await content.restore(game.id, second.id, child.id);
});

test("legacy unlinked pass contents remain editable but new records require a pass", async () => {
  const { game, owner, content } = await setup();
  const old = await db.gameAddOn.create({ data: { ownershipId: owner.id, name: "旧内容", acquisitionType: "PASS_INCLUDED", paidAmountCny: 0, includeInCost: false } });
  await content.update(game.id, owner.id, old.id, { name: "旧内容改名", acquisitionType: "PASS_INCLUDED", parentAddOnId: null });
  await assert.rejects(content.create(game.id, owner.id, { name: "未关联的新内容", acquisitionType: "PASS_INCLUDED", paidAmountCny: 0 }));
});

test("expiry is inclusive, inherits the earlier pass date, and does not follow physical ownership status", async () => {
  const { game, owner, content, catalog } = await setup();
  const pass = await content.create(game.id, owner.id, { name: "会员季票", type: "SeasonPass", acquisitionType: "SUBSCRIPTION", paidAmountCny: 0, accessStatus: "AVAILABLE", accessExpiresAt: "2026-12-20" });
  const child = await content.create(game.id, owner.id, { name: "章节", acquisitionType: "PASS_INCLUDED", parentAddOnId: pass.id, paidAmountCny: 0, accessExpiresAt: "2026-12-25" });
  assert.equal(addOnAccess(child, [pass], new Date("2026-12-20T12:00:00")).label, "今日到期");
  assert.equal(addOnAccess(child, [pass], new Date("2026-12-21T12:00:00")).state, "expired");
  await db.gameOwnership.update({ where: { id: owner.id }, data: { ownershipStatus: "SOLD" } });
  const detail = (await catalog.getById(game.id))!;
  assert.equal(addOnAccess(detail.ownerships[0].addOns.find((item) => item.id === child.id)!, detail.ownerships[0].addOns, new Date("2026-12-19")).state, "expiring");
  await content.update(game.id, owner.id, pass.id, { accessStatus: "ENDED" });
  assert.equal(addOnAccess(child, [{ ...pass, accessStatus: "ENDED" }], new Date("2026-12-19")).state, "ended");
});

test("expiry aggregation deduplicates pass children and populates dashboard and reminder counts", async () => {
  const { game, owner, content } = await setup();
  const pass = await content.create(game.id, owner.id, { name: "限时季票", type: "SeasonPass", paidAmountCny: 80, accessExpiresAt: "2026-12-20", accessStatus: "AVAILABLE" });
  await content.create(game.id, owner.id, { name: "继承期限", acquisitionType: "PASS_INCLUDED", parentAddOnId: pass.id, paidAmountCny: 0 });
  await content.create(game.id, owner.id, { name: "提前到期内容", acquisitionType: "PASS_INCLUDED", parentAddOnId: pass.id, paidAmountCny: 0, accessExpiresAt: "2026-12-15" });
  const now = new Date("2026-12-09T12:00:00");
  const facts = await loadGameAddOnExpiryFacts(db, now);
  assert.equal(facts.length, 2);
  assert.equal(buildReminderCenterItems({ today: now, assets: [], reminders: [], gameAddOns: facts }).length, 2);
  assert.equal(buildDashboardRecentItems({ now, assets: [], subscriptions: [], gameAddOns: facts }).items.length, 2);
  assert.equal((await loadGameAddOnExpiryFacts(db, new Date("2027-01-01"))).length, 0);
});

test("fractional refunds leave list and detail totals equal to the cent", async () => {
  const { game, owner, content, refunds, catalog } = await setup();
  const addon = await content.create(game.id, owner.id, { name: "小数金额", paidAmountCny: 19.99, purchaseDate: "2026-01-02" });
  await refunds.create(game.id, owner.id, addon.id, { amountCny: 9.99, refundedAt: "2026-02-01" });
  const detail = (await catalog.getById(game.id))!;
  const page = await catalog.listPage({ view: "library" }, { page: 1, pageSize: 48 });
  assert.equal(detail.summary.realCost, 110); assert.equal(page.summary.yearSpend, 110); assert.equal(page.summary.realCost, 110);
});
