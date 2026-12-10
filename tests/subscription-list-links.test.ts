import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { prepareIsolatedDatabase } from "./fixtures/isolated-db";
import { matchesSubscriptionListFilters } from "../src/lib/subscription-list-filter";

type StatisticsFilters = import("../src/lib/statistics/types").StatisticsFilters;
type DistributionItem = import("../src/lib/statistics/types").DistributionItem;

let database: ReturnType<typeof prepareIsolatedDatabase>;
let prisma: (typeof import("../src/lib/prisma"))["prisma"];
let repository: (typeof import("../src/lib/statistics/repository"))["prismaStatisticsRepository"];
let build: (typeof import("../src/lib/statistics/subscription-statistics"))["buildSubscriptionStatistics"];
let buildBuckets: (typeof import("../src/lib/statistics/range"))["buildBuckets"];
let route: typeof import("../src/app/api/assets/route");

const NOW = new Date("2026-04-30T04:00:00.000Z");
const utc = (day: string) => new Date(`${day}T00:00:00.000Z`);
const filters: StatisticsFilters = {
  scope: "subscriptions", preset: "all", from: utc("2026-01-01"), to: NOW, comparison: "none"
};

before(async () => {
  database = prepareIsolatedDatabase("subscription-links");
  ({ prisma } = await import("../src/lib/prisma"));
  ({ prismaStatisticsRepository: repository } = await import("../src/lib/statistics/repository"));
  ({ buildSubscriptionStatistics: build } = await import("../src/lib/statistics/subscription-statistics"));
  ({ buildBuckets } = await import("../src/lib/statistics/range"));
  route = await import("../src/app/api/assets/route");
});

after(async () => {
  await prisma?.$disconnect();
  database?.cleanup();
});

beforeEach(async () => {
  await prisma.subscriptionBill.deleteMany();
  await prisma.asset.deleteMany();
  const base = {
    isSubscription: true, status: "ACTIVE" as const, subStatus: "active", price: 30,
    purchaseDate: utc("2026-01-01"), nextRenewalDate: utc("2026-06-01"), serviceExpiresAt: utc("2026-06-01")
  };
  await prisma.asset.createMany({ data: [
    { ...base, id: "link-official-wechat", assetCode: "L1", name: "官网微信支付", billingCycle: "MONTHLY",
      subscriptionSource: "official", paymentMethod: "微信支付" },
    { ...base, id: "link-store-alipay", assetCode: "L2", name: "商店支付宝", billingCycle: "YEARLY",
      subscriptionSource: "app_store", paymentMethod: "支付宝" },
    { ...base, id: "link-blank", assetCode: "L3", name: "未填写来源", billingCycle: "MONTHLY",
      subscriptionSource: null, paymentMethod: null },
    { ...base, id: "link-empty-payment", assetCode: "L4", name: "空付款方式", billingCycle: "CUSTOM",
      subscriptionSource: "official", paymentMethod: "" },
    { ...base, id: "link-blank-cycle", assetCode: "L5", name: "未填写周期", billingCycle: null,
      subscriptionSource: "other", paymentMethod: null },
    // 历史数据：付款方式带首尾空格 / 只有空白，验证分组与筛选使用同一份原文
    { ...base, id: "link-padded", assetCode: "L6", name: "带空格的付款方式", billingCycle: "MONTHLY",
      subscriptionSource: "official", paymentMethod: " 微信支付 " },
    { ...base, id: "link-blankish", assetCode: "L7", name: "只有空白的付款方式", billingCycle: "MONTHLY",
      subscriptionSource: "app_store", paymentMethod: " " },
    // 不计入分布的状态：暂停、一次性买断、未开始
    { ...base, id: "link-paused", assetCode: "L8", name: "已暂停服务", billingCycle: "MONTHLY",
      status: "RETIRED", subStatus: "paused", subscriptionSource: "official", paymentMethod: "微信支付" },
    { ...base, id: "link-buyout", assetCode: "L9", name: "买断工具", billingCycle: "ONE_TIME",
      subscriptionSource: "official", paymentMethod: "微信支付" },
    { ...base, id: "link-future", assetCode: "L10", name: "尚未开始", billingCycle: "MONTHLY",
      purchaseDate: utc("2027-06-01"), subscriptionSource: "official", paymentMethod: "微信支付" }
  ] });
});

async function distributions(): Promise<DistributionItem[]> {
  const rows = await repository.loadSubscriptionRows();
  return build({ ...rows, filters, buckets: buildBuckets(filters), now: NOW }).distributions;
}

type ListRow = Parameters<typeof matchesSubscriptionListFilters>[0] & { id: string };

async function listRows(search: string): Promise<ListRow[]> {
  const response = await route.GET(new Request(`http://localhost/api/assets?${search}`));
  assert.equal(response.status, 200);
  return await response.json() as ListRow[];
}

/**
 * 复刻页面的完整链路：只把服务端能表达的参数发给接口（与 SubscriptionManager 一致），
 * 状态/周期/续费模式再用页面同一个函数在本地过滤，避免接口提前筛掉而掩盖客户端回归。
 */
async function visibleIds(search: string) {
  const params = new URL(`http://localhost/api/assets?${search}`).searchParams;
  const filters = {
    status: params.get("status") ?? "",
    billingCycle: params.get("billingCycle") ?? "",
    autoRenew: params.get("autoRenew") ?? ""
  };
  const request = new URLSearchParams({
    subscription: "true",
    search: params.get("search") ?? "",
    tagId: params.get("tagId") ?? ""
  });
  if (params.get("subscriptionSource")) request.set("subscriptionSource", params.get("subscriptionSource")!);
  if (params.get("paymentMethod")) request.set("paymentMethod", params.get("paymentMethod")!);

  const rows = await listRows(request.toString());
  return rows
    .filter((row) => matchesSubscriptionListFilters(row, filters, NOW))
    .map((row) => row.id)
    .sort();
}

/** 把统计分布生成的链接当成用户点击，走「接口 + 页面筛选」的完整链路。 */
async function followHref(item: DistributionItem | undefined) {
  assert.ok(item?.href, "分布项缺少链接");
  const url = new URL(item.href, "http://localhost");
  assert.equal(url.pathname, "/subscriptions");
  return visibleIds(`subscription=true&${url.searchParams.toString()}`);
}

test("来源与付款方式分布链接进入列表后真正应用筛选", async () => {
  const items = await distributions();
  const byKey = (key: string) => items.find((item) => item.key === key);

  assert.deepEqual(await followHref(byKey("source-official")),
    ["link-empty-payment", "link-official-wechat", "link-padded"]);
  assert.deepEqual(await followHref(byKey("source-app_store")), ["link-blankish", "link-store-alipay"]);
  assert.deepEqual(await followHref(byKey("source-other")), ["link-blank-cycle"]);
  assert.deepEqual(await followHref(byKey("payment-微信支付")), ["link-official-wechat"]);
});

test("「未填写」分组同时匹配数据库空值与空字符串", async () => {
  const items = await distributions();
  assert.deepEqual(await followHref(items.find((item) => item.key === "source-unknown")), ["link-blank"]);
  assert.deepEqual(await followHref(items.find((item) => item.key === "payment-unknown")),
    ["link-blank", "link-blank-cycle", "link-empty-payment"]);
  assert.deepEqual(await followHref(items.find((item) => item.key === "cycle-UNKNOWN")), ["link-blank-cycle"]);
});

test("带空格与中文的取值在链接中编码完整，不被截断", async () => {
  const items = await distributions();
  const payment = items.find((item) => item.key === "payment-微信支付");
  assert.ok(payment?.href?.includes("%E5%BE%AE%E4%BF%A1%E6%94%AF%E4%BB%98"));
});

test("来源、付款方式与计费周期可以组合筛选，清空后回到全部订阅", async () => {
  assert.deepEqual(await visibleIds("subscription=true&status=ACTIVE&subscriptionSource=official&paymentMethod=微信支付"),
    ["link-official-wechat"]);
  assert.deepEqual(await visibleIds("subscription=true&status=ACTIVE&subscriptionSource=official&billingCycle=MONTHLY"),
    ["link-official-wechat", "link-padded"]);
  assert.deepEqual(await visibleIds("subscription=true&status=ACTIVE&subscriptionSource=official&paymentMethod=unknown"),
    ["link-empty-payment"]);
  // 清空筛选（没有任何参数）时返回全部未删除订阅
  assert.equal((await listRows("subscription=true")).length,
    await prisma.asset.count({ where: { isSubscription: true, deletedAt: null } }));
});

test("分布链接的条数与图表计数一致，不混入暂停、买断与未开始", async () => {
  const items = await distributions();
  for (const item of items) {
    const ids = await followHref(item);
    assert.equal(ids.length, item.value, `${item.key}：图表 ${item.value} 条，链接得到 ${ids.length} 条`);
    assert.equal(ids.length, item.count ?? item.value);
  }

  const official = await followHref(items.find((item) => item.key === "source-official"));
  assert.ok(!official.includes("link-paused"), "暂停的订阅不应出现在活跃分布结果中");
  assert.ok(!official.includes("link-buyout"), "一次性买断不应出现在活跃分布结果中");
  assert.ok(!official.includes("link-future"), "未开始的订阅不应出现在活跃分布结果中");

  // 「全部订阅」时这些记录仍然存在，说明过滤来自状态条件而不是数据缺失
  const all = await listRows("subscription=true");
  assert.equal(all.length, await prisma.asset.count({ where: { isSubscription: true, deletedAt: null } }));
  assert.ok(all.some((row) => row.id === "link-future"));
});

test("带空格的历史取值保留为独立分组，并能精确筛回同一批记录", async () => {
  const items = await distributions();
  const padded = items.find((item) => item.key === "payment- 微信支付 ");
  assert.ok(padded, "带空格的历史值应保留原文分组");
  assert.equal(padded.value, 1);
  assert.deepEqual(await followHref(padded), ["link-padded"]);
  // 常规分组不会混入带空格的记录
  assert.deepEqual(await followHref(items.find((item) => item.key === "payment-微信支付")), ["link-official-wechat"]);
  // 只有空白的取值同样是一个可筛回的分组，而不是「未填写」
  const blankish = items.find((item) => item.key === "payment- ");
  assert.ok(blankish, "仅含空白的取值应保留为独立分组");
  assert.deepEqual(await followHref(blankish), ["link-blankish"]);
});
