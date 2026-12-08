import { test, expect } from "@playwright/test";

test("时间线分页保留筛选和排序，DatePicker 取代自由日期输入", async ({ page, request }) => {
  const prefix = `Timeline regression ${Date.now()} `;
  const ids: string[] = [];
  try {
    for (let start = 0; start < 53; start += 8) {
      const rows = await Promise.all(Array.from({ length: Math.min(8, 53 - start) }, async (_, index) => {
        const response = await request.post("/api/assets", { data: {
          name: `${prefix}${String(start + index).padStart(3, "0")}`, price: 10, purchaseDate: "2026-03-01", isSubscription: false,
        } });
        expect(response.ok()).toBeTruthy();
        return response.json();
      }));
      ids.push(...rows.map(row => row.id));
    }
    await page.goto(`/timeline?type=purchase&sort=asc&search=${encodeURIComponent(prefix)}`);
    await expect(page.locator(".timeline-event-card")).toHaveCount(48);
    await expect(page.getByRole("navigation", { name: "列表分页" })).toContainText("共 53 条");
    await expect(page.getByRole("button", { name: /起始时间，/ })).toBeVisible();
    await expect(page.locator('input[type="date"]')).toHaveCount(0);
    await page.getByRole("link", { name: "下一页", exact: true }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.locator(".timeline-event-card")).toHaveCount(5);
    expect(new URL(page.url()).searchParams.get("search")?.trim()).toBe(prefix.trim());
    expect(new URL(page.url()).searchParams.get("sort")).toBe("asc");
    await page.getByRole("link", { name: "上一页", exact: true }).click();
    await expect(page.locator(".timeline-event-card")).toHaveCount(48);
  } finally {
    for (const id of ids) await request.delete(`/api/assets/${id}`);
  }
});

test("专用记录 API 与兼容 PATCH 共用校验，禁止修改已删除资产", async ({ request }) => {
  const response = await request.post("/api/assets", { data: { name: "Record regression", isSubscription: false, price: 100 } });
  const asset = await response.json();
  try {
    const addOn = await request.post(`/api/assets/${asset.id}/addons`, { data: { name: "Case", amount: 20, includeInCost: false } });
    expect(addOn.status()).toBe(200);
    const record = await addOn.json();
    expect(record.included).toBe(false);
    expect((await request.patch(`/api/assets/${asset.id}`, { data: { action: "addon", name: "Bad", amount: -1 } })).status()).toBe(400);
    expect((await request.post(`/api/assets/${asset.id}/maintenance`, { data: "{broken", headers: { "content-type": "application/json" } })).status()).toBe(400);
    expect((await request.patch(`/api/assets/${asset.id}`, { data: { action: "trash" } })).ok()).toBeTruthy();
    expect((await request.post(`/api/assets/${asset.id}/maintenance`, { data: { type: "维修", cost: 10 } })).status()).toBe(404);
    expect((await request.delete(`/api/assets/${asset.id}/addons/${record.id}`)).status()).toBe(404);
    expect((await request.patch(`/api/assets/${asset.id}`, { data: { action: "restore" } })).ok()).toBeTruthy();
    expect((await request.delete(`/api/assets/${asset.id}/addons/${record.id}`)).ok()).toBeTruthy();
  } finally { await request.delete(`/api/assets/${asset.id}`); }
});

test("维护抽屉网络失败后可继续编辑和重试", async ({ page, request }) => {
  const response = await request.post("/api/assets", { data: { name: "Drawer retry regression", isSubscription: false, price: 100 } });
  const asset = await response.json();
  try {
    await page.goto(`/assets/${asset.id}`);
    await page.getByRole("link", { name: "维护记录", exact: true }).click();
    await page.getByRole("button", { name: "添加维护记录", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "添加维护记录", exact: true });
    await drawer.locator('input[name="cost"]').fill("17");
    const endpoint = `**/api/assets/${asset.id}/maintenance`;
    await page.route(endpoint, route => route.abort("failed"));
    await drawer.getByRole("button", { name: "保存记录", exact: true }).click();
    await expect(drawer.getByRole("alert")).toBeVisible();
    await expect(drawer.getByRole("button", { name: "保存记录", exact: true })).toBeEnabled();
    await page.unroute(endpoint);
    await drawer.getByRole("button", { name: "保存记录", exact: true }).click();
    await expect(drawer).toHaveCount(0);
    const detail = await (await request.get(`/api/assets/${asset.id}`)).json();
    expect(detail.maintenanceRecords).toHaveLength(1);
    expect(detail.maintenanceRecords[0].cost).toBe(17);
  } finally { await request.delete(`/api/assets/${asset.id}`); }
});
