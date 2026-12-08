import { test, expect } from "@playwright/test";

test("资产请求失败可重试，不会永久停留在加载状态", async ({ page }) => {
  await page.route("**/api/assets?**", route => route.fulfill({ status: 503, json: { error: "unavailable" } }));
  await page.goto("/assets");
  const error = page.getByRole("alert").filter({ hasText: "资产暂时无法加载" });
  await expect(error).toBeVisible();
  await expect(page.getByText("还没有实物资产", { exact: true })).toHaveCount(0);
  await page.unroute("**/api/assets?**");
  await error.getByRole("button", { name: "重试" }).click();
  await expect(error).toHaveCount(0);
  await expect(page.locator(".asset-card").first()).toBeVisible();
});

test("游戏请求失败保留明确错误状态并支持重试", async ({ page }) => {
  await page.route("**/api/games?**", route => route.fulfill({ status: 503, json: { error: "unavailable" } }));
  await page.goto("/games");
  const error = page.getByRole("alert").filter({ hasText: "游戏库暂时无法加载" });
  await expect(error).toBeVisible();
  await expect(page.getByText("没有符合条件的游戏", { exact: true })).toHaveCount(0);
  await page.unroute("**/api/games?**");
  await error.getByRole("button", { name: "重试" }).click();
  await expect(error).toHaveCount(0);
  await expect(page.locator(".game-library-card-body").first()).toBeVisible();
});

test("分页仅渲染当前页，资产概览使用全量摘要", async ({ page }) => {
  const requests: number[] = [];
  await page.route("**/api/assets?**", async route => {
    const params = new URL(route.request().url()).searchParams;
    const currentPage = Number(params.get("page"));
    requests.push(currentPage);
    const i = currentPage === 2 ? 49 : 1;
    await route.fulfill({ json: {
      items: [{ id: `asset-${i}`, name: `分页资产 ${i}`, assetCode: `TEST-${i}`, status: "ACTIVE", price: 100,
        isSubscription: false, autoRenew: false, tags: [], createdAt: "2026-01-01", updatedAt: "2026-01-01",
        costTotals: { addOnsIncluded: 0, maintenanceIncluded: 0 } }],
      total: 60, page: currentPage, pageSize: 48,
      summary: { amount: 6000, daily: 60, activeCount: 60, retiredCount: 0, soldCount: 0 },
    } });
  });
  await page.goto("/assets");
  await expect(page.locator(".asset-card")).toHaveCount(1);
  await expect(page.locator(".overview-bar-number")).toContainText("6,000");
  await page.getByRole("button", { name: "下一页" }).click();
  await expect(page.locator(".asset-card")).toContainText("分页资产 49");
  await expect(page.locator(".overview-bar-number")).toContainText("6,000");
  expect(requests).toContain(2);
});
