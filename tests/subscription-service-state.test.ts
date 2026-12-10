import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { prepareIsolatedDatabase } from "./fixtures/isolated-db";

type StatisticsFilters = import("../src/lib/statistics/types").StatisticsFilters;

let database: ReturnType<typeof prepareIsolatedDatabase>;
let prisma: (typeof import("../src/lib/prisma"))["prisma"];
let repository: (typeof import("../src/lib/statistics/repository"))["prismaStatisticsRepository"];
let build: (typeof import("../src/lib/statistics/subscription-statistics"))["buildSubscriptionStatistics"];
let buildBuckets: (typeof import("../src/lib/statistics/range"))["buildBuckets"];
let SubscriptionService: (typeof import("../src/lib/subscription-service"))["SubscriptionService"];
let createAssetService: (typeof import("../src/lib/asset-service"))["createAssetService"];
let AssetWriteError: (typeof import("../src/lib/asset-service"))["AssetWriteError"];
let subscriptionRoute: typeof import("../src/app/api/subscriptions/[id]/route");

const NOW = new Date("2026-04-30T04:00:00.000Z");
const utc = (day: string) => new Date(`${day}T00:00:00.000Z`);
const filters: StatisticsFilters = {
  scope: "subscriptions", preset: "all", from: utc("2020-01-01"), to: NOW, comparison: "none"
};

before(async () => {
  database = prepareIsolatedDatabase("subscription-state");
  ({ prisma } = await import("../src/lib/prisma"));
  ({ prismaStatisticsRepository: repository } = await import("../src/lib/statistics/repository"));
  ({ buildSubscriptionStatistics: build } = await import("../src/lib/statistics/subscription-statistics"));
  ({ buildBuckets } = await import("../src/lib/statistics/range"));
  ({ SubscriptionService } = await import("../src/lib/subscription-service"));
  ({ createAssetService, AssetWriteError } = await import("../src/lib/asset-service"));
  subscriptionRoute = await import("../src/app/api/subscriptions/[id]/route");
});

after(async () => {
  await prisma?.$disconnect();
  database?.cleanup();
});

beforeEach(async () => {
  await prisma.subscriptionBill.deleteMany();
  await prisma.reminder.deleteMany();
  await prisma.asset.deleteMany();
  // 旧数据：业务状态已过期，资产状态仍是 ACTIVE（复现「恢复后 subStatus 仍为 expired」的场景）
  await prisma.asset.create({
    data: {
      id: "sub-legacy", assetCode: "SS-LEGACY", name: "旧版笔记", isSubscription: true,
      status: "ACTIVE", subStatus: "expired", price: 99, billingCycle: "YEARLY",
      purchaseDate: utc("2025-01-01"), nextRenewalDate: utc("2026-06-01"), serviceExpiresAt: utc("2026-01-01"),
      autoRenew: false, renewalMode: "manual",
      subscriptionBills: { create: [{ billDate: utc("2025-01-01"), amount: 99, status: "paid" }] }
    }
  });
  await prisma.asset.create({
    data: {
      id: "sub-running", assetCode: "SS-RUNNING", name: "在线绘图", isSubscription: true,
      status: "ACTIVE", subStatus: "active", price: 30, billingCycle: "MONTHLY",
      purchaseDate: utc("2026-01-01"), nextRenewalDate: utc("2026-05-20"), serviceExpiresAt: utc("2026-05-20"),
      autoRenew: true, renewalMode: "auto", renewalPrice: 30,
      subscriptionBills: { create: [{ billDate: utc("2026-04-20"), amount: 30, status: "paid" }] }
    }
  });
});

async function activeCount() {
  const rows = await repository.loadSubscriptionRows();
  const stats = build({ ...rows, filters, buckets: buildBuckets(filters), now: NOW });
  return stats.metrics.find((item) => item.key === "active-count")?.value;
}

async function soonCount() {
  const rows = await repository.loadSubscriptionRows();
  const stats = build({ ...rows, filters, buckets: buildBuckets(filters), now: NOW });
  return stats.metrics.find((item) => item.key === "renewals-soon-count")?.value;
}

async function loadSubscription(id: string) {
  return prisma.asset.findUniqueOrThrow({ where: { id } });
}

test("恢复已过期订阅同时修正业务状态与资产状态，活跃统计立即包含它", async () => {
  assert.equal(await activeCount(), 1);

  await SubscriptionService.update("sub-legacy", { status: "active" });

  const restored = await loadSubscription("sub-legacy");
  assert.equal(restored.subStatus, "active");
  assert.equal(restored.status, "ACTIVE");
  assert.equal(await activeCount(), 2);

  // 恢复不生成账单、不延长权益、不猜测付款日期、不打开自动续费
  assert.equal(await prisma.subscriptionBill.count({ where: { assetId: "sub-legacy" } }), 1);
  assert.equal(restored.serviceExpiresAt?.toISOString(), utc("2026-01-01").toISOString());
  assert.equal(restored.nextRenewalDate?.toISOString(), utc("2026-06-01").toISOString());
  assert.equal(restored.autoRenew, false);
  assert.equal(restored.renewalMode, "manual");
  assert.equal(await prisma.reminder.count({ where: { assetId: "sub-legacy" } }), 0);
});

test("暂停服务把资产状态同步为 RETIRED，并退出活跃数量与当前费用折算", async () => {
  await SubscriptionService.update("sub-running", { status: "paused" });

  const paused = await loadSubscription("sub-running");
  assert.equal(paused.subStatus, "paused");
  assert.equal(paused.status, "RETIRED");
  // legacy 仍是 expired，paused 的 running 也退出活跃，因此活跃数量为 0
  assert.equal(await activeCount(), 0);
  assert.equal(await prisma.subscriptionBill.count({ where: { assetId: "sub-running" } }), 1);
});

test("停止续费只调整续费安排，保留权益、状态与付款历史", async () => {
  const before = (await soonCount()) ?? 0;
  await SubscriptionService.update("sub-running", { renewalMode: "stop" });

  const stopped = await loadSubscription("sub-running");
  assert.equal(stopped.renewalMode, "stop");
  assert.equal(stopped.autoRenew, false);
  assert.equal(stopped.subStatus, "active");
  assert.equal(stopped.status, "ACTIVE");
  assert.equal(stopped.serviceExpiresAt?.toISOString(), utc("2026-05-20").toISOString());
  assert.equal(await prisma.subscriptionBill.count({ where: { assetId: "sub-running" } }), 1);
  assert.equal(await activeCount(), 1);
  assert.equal(await soonCount(), before - 1);
});

test("列表使用的订阅状态接口把暂停/恢复写进数据库，并同步活跃统计", async () => {
  const context = { params: Promise.resolve({ id: "sub-running" }) };
  const call = (body: unknown) => subscriptionRoute.PUT(new Request("http://localhost/api/subscriptions/sub-running", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  }), context);

  const paused = await call({ status: "paused" });
  assert.equal(paused.status, 200);
  assert.equal((await paused.json() as { status: string }).status, "paused");
  const pausedRow = await loadSubscription("sub-running");
  assert.equal(pausedRow.status, "RETIRED");
  assert.equal(pausedRow.subStatus, "paused");
  assert.equal(await activeCount(), 0);

  const resumed = await call({ status: "active" });
  assert.equal(resumed.status, 200);
  const resumedRow = await loadSubscription("sub-running");
  assert.equal(resumedRow.status, "ACTIVE");
  assert.equal(resumedRow.subStatus, "active");
  assert.equal(await activeCount(), 1);
  // 恢复不产生账单，也不改动权益与续费安排
  assert.equal(await prisma.subscriptionBill.count({ where: { assetId: "sub-running" } }), 1);
  assert.equal(resumedRow.serviceExpiresAt?.toISOString(), utc("2026-05-20").toISOString());
  assert.equal(resumedRow.nextRenewalDate?.toISOString(), utc("2026-05-20").toISOString());

  const invalid = await call({ status: "unknown-status" });
  assert.equal(invalid.status, 400);
});

test("旧版已停用记录（subStatus 为空）可通过状态接口直接恢复", async () => {
  await prisma.asset.create({ data: {
    id: "sub-legacy-retired", assetCode: "SS-LR", name: "旧版工具箱", isSubscription: true,
    status: "RETIRED", subStatus: null, price: 40, billingCycle: "MONTHLY",
    purchaseDate: utc("2025-03-01"), nextRenewalDate: utc("2026-06-01"),
    renewalMode: "manual", autoRenew: false,
    subscriptionBills: { create: [{ billDate: utc("2025-03-01"), amount: 40, status: "paid" }] }
  } });
  assert.equal(await activeCount(), 1); // 只有 sub-running

  const response = await subscriptionRoute.PUT(new Request("http://localhost/api/subscriptions/sub-legacy-retired", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "active" })
  }), { params: Promise.resolve({ id: "sub-legacy-retired" }) });
  assert.equal(response.status, 200);

  const restored = await loadSubscription("sub-legacy-retired");
  assert.equal(restored.status, "ACTIVE");
  assert.equal(restored.subStatus, "active");
  assert.equal(await activeCount(), 2);
  // 恢复旧记录同样不生成账单、不改付款计划
  assert.equal(await prisma.subscriptionBill.count({ where: { assetId: "sub-legacy-retired" } }), 1);
  assert.equal(restored.nextRenewalDate?.toISOString(), utc("2026-06-01").toISOString());
});

test("实物资产接口拒绝修改订阅状态，状态只能由 SubscriptionService 变更", async () => {
  const service = createAssetService(prisma);
  await assert.rejects(
    () => service.patch("sub-running", { action: "status", status: "RETIRED" }),
    (error: unknown) => error instanceof AssetWriteError && /订阅状态/.test(error.message)
  );
  const untouched = await loadSubscription("sub-running");
  assert.equal(untouched.status, "ACTIVE");
  assert.equal(untouched.subStatus, "active");
});
