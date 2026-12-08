import { test, expect } from "@playwright/test";

test("资产新增编辑校验拒绝负数和回收站写入，零元售出保留", async ({ request }) => {
  for (const data of [null, [], { name: "Bad", price: -1 }, { name: "Bad", isSubscription: "false" }, { name: "Bad", purchaseDate: "2026-02-30" }]) {
    expect((await request.post("/api/assets", { data })).status()).toBe(400);
  }
  expect((await request.post("/api/assets", { data: "{bad", headers: { "content-type": "application/json" } })).status()).toBe(400);
  const created = await request.post("/api/assets", { data: { name: "Round3 write", price: 100, soldPrice: 0 } });
  expect(created.ok()).toBeTruthy();
  const asset = await created.json();
  try {
    expect(asset.soldPrice).toBe(0);
    expect((await request.put(`/api/assets/${asset.id}`, { data: { name: "Changed", isSubscription: true } })).status()).toBe(400);
    await request.patch(`/api/assets/${asset.id}`, { data: { action: "trash" } });
    expect((await request.put(`/api/assets/${asset.id}`, { data: { name: "Overwritten", price: 999 } })).status()).toBe(404);
    const current = await (await request.get(`/api/assets/${asset.id}`)).json();
    expect(current.name).toBe(asset.name); expect(current.price).toBe(100); expect(current.isSubscription).toBe(false);
  } finally { await request.delete(`/api/assets/${asset.id}`); }
});

test("位置元数据独立且轻量，分页切换和清空覆盖全部资产", async ({ page, request }) => {
  const location = await (await request.post("/api/locations", { data: { name: `Round3 location ${Date.now()}` } })).json();
  const ids: string[] = [];
  try {
    for (let start = 0; start < 51; start += 8) {
      const rows = await Promise.all(Array.from({ length: Math.min(8, 51 - start) }, async (_, i) => {
        const response = await request.post("/api/assets", { data: { name: `Round3 loc ${start + i}`, price: 10, locationId: location.id } });
        expect(response.ok()).toBeTruthy(); return response.json();
      }));
      ids.push(...rows.map(row => row.id));
    }
    const overview = await (await request.get("/api/locations")).json();
    expect(overview.unsetAssets).toBeUndefined();
    const node = overview.locations.find((row: { id: string }) => row.id === location.id);
    expect(node.assets).toBeUndefined(); expect(node.totalAssets).toBeUndefined(); expect(node.directAssetCount).toBe(51);
    let overviewReads = 0;
    page.on("request", req => { if (new URL(req.url()).pathname === "/api/locations" && !new URL(req.url()).search) overviewReads++; });
    await page.goto(`/locations?selected=${location.id}`);
    await expect(page.locator(".location-asset-row")).toHaveCount(48);
    await page.getByRole("button", { name: "下一页", exact: true }).click();
    await expect(page.locator(".location-asset-row")).toHaveCount(3);
    expect(overviewReads).toBe(1);
    await page.getByRole("button", { name: "上一页", exact: true }).click();
    await expect(page.locator(".location-asset-row")).toHaveCount(48);
    await page.locator(".location-more-menu summary").click();
    await page.getByRole("button", { name: "清空本位置资产", exact: true }).click();
    await expect(page.locator(".taxonomy-modal")).toContainText("51 件资产");
    await page.getByRole("button", { name: "确认移动", exact: true }).click();
    await expect(page.locator(".taxonomy-modal")).toHaveCount(0);
    await expect(page.locator(".location-asset-row")).toHaveCount(0);
    const after = await (await request.get(`/api/locations?locationId=${location.id}&page=1`)).json();
    expect(after.total).toBe(0);
  } finally {
    for (const id of ids) await request.delete(`/api/assets/${id}`);
    await request.delete("/api/locations", { data: { id: location.id, clearAssets: true } });
  }
});

test("订阅汇总失败不阻塞列表，搜索不重拉汇总，汇总可独立重试", async ({ page }) => {
  let summaries = 0;
  let assetReads = 0;
  let failSummary = true;
  await page.route("**/api/subscriptions/summary", async route => {
    summaries++;
    if (failSummary) await route.fulfill({ status: 500, json: { error: "test failure" } });
    else await route.continue();
  });
  page.on("request", req => { if (new URL(req.url()).pathname === "/api/assets") assetReads++; });
  await page.goto("/subscriptions");
  await expect(page.locator(".subscription-card").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "重试汇总" })).toBeVisible();
  await expect(page.locator(".overview-bar-number").first()).toContainText("—");
  const initialReads = assetReads;
  await page.getByPlaceholder("搜索订阅名称").fill("NotFound round3");
  await expect.poll(() => assetReads).toBeGreaterThan(initialReads);
  await expect(page.locator(".subscription-card")).toHaveCount(0);
  expect(summaries).toBe(1);
  failSummary = false;
  await page.getByRole("button", { name: "重试汇总" }).click();
  await expect(page.getByRole("button", { name: "重试汇总" })).toHaveCount(0);
  await expect(page.locator(".overview-bar-number").first()).not.toContainText("—");
  expect(summaries).toBe(2);
});

test("订阅列表失败不阻塞全局汇总，列表可以独立重试", async ({ page }) => {
  let summaries = 0;
  await page.route("**/api/subscriptions/summary", async route => { summaries++; await route.continue(); });
  const assetRoute = "**/api/assets?subscription=true*";
  await page.route(assetRoute, route => route.fulfill({ status: 500, json: { error: "test failure" } }));
  await page.goto("/subscriptions");
  await expect(page.locator(".form-error-banner")).toContainText("订阅列表暂时无法加载");
  await expect(page.locator(".overview-bar-number").first()).not.toHaveText(/—/);
  await page.unroute(assetRoute);
  await page.getByRole("button", { name: "重试", exact: true }).click();
  await expect(page.locator(".subscription-card").first()).toBeVisible();
  expect(summaries).toBe(1);
});
