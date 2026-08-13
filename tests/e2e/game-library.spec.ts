import { test, expect } from "@playwright/test";

/**
 * 游戏库完整用户旅程 E2E（Task 14）
 *
 * 数据来源：data/seesum-e2e.db（固定 fixture，见 scripts/setup-statistics-e2e.cjs）。
 * 游戏 fixture 口径：累计投入 928（含 DLC 30）/ 当前持有投入 628 / 历史真实成本 728（回收 200）。
 */

test.describe("游戏库用户旅程", () => {
  test("游戏库列表：双版本卡片与摘要", async ({ page }) => {
    await page.goto("/games");
    // 我的游戏视图默认（role=tab）
    await expect(page.getByRole("tab", { name: "我的游戏" })).toHaveAttribute("aria-selected", "true");
    // G1 多版本游戏卡片展示双平台
    const card = page.locator(".game-library-card-body", { hasText: "G1 多版本游戏" }).first();
    await expect(card).toContainText("Steam");
    await expect(card).toContainText("Switch");
    // 摘要区展示当前收藏 / 当前持有投入（active ownerships 含 DLC = 628）
    await expect(page.locator(".game-library-summary")).toContainText("当前收藏");
    await expect(page.locator(".game-library-summary")).toContainText("¥628");
  });

  test("愿望单视图：仅愿望单游戏展示", async ({ page }) => {
    await page.goto("/games?view=wishlist");
    await expect(page.getByRole("tab", { name: "愿望单" })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".game-library-card-body", { hasText: "G7 愿望单游戏" }).first()).toBeVisible();
    // G7 无持有版本，我的游戏视图不出现
    await page.goto("/games");
    await expect(page.locator(".game-library-card-body", { hasText: "G7 愿望单游戏" })).toHaveCount(0);
  });

  test("游戏详情：持有版本、评分与成本分析", async ({ page }) => {
    await page.goto("/games");
    await page.getByRole("link", { name: /G1 多版本游戏/ }).first().click();
    await expect(page).toHaveURL(/\/games\/[^/]+$/);
    // 档案标题与评分（8.5 / 10）
    await expect(page.locator("h1")).toContainText("G1 多版本游戏");
    await expect(page.getByText("8.5 / 10")).toBeVisible();
    // 两个持有版本（Steam 数字 68 / Switch 卡带 350）
    await expect(page.locator(".game-ownership-card", { hasText: "Steam" }).first()).toBeVisible();
    await expect(page.locator(".game-ownership-card", { hasText: "Switch" }).first()).toBeVisible();
    // 成本分析：累计投入 418（68+350）
    await expect(page.locator(".game-metrics-grid")).toContainText("¥418");
  });

  test("已卖出游戏：真实成本 = 投入 - 回收", async ({ page }) => {
    await page.goto("/games");
    await page.getByRole("link", { name: /G2 已卖出游戏/ }).first().click();
    await expect(page).toHaveURL(/\/games\/[^/]+$/);
    // 卖出版本 + 真实成本 100（300 - 200）
    await expect(page.locator(".game-ownership-card", { hasText: "已卖出" }).first()).toBeVisible();
    await expect(page.locator(".game-metrics-grid")).toContainText("¥100");
  });

  test("时间线：购买 / 追加消费 / 回收事件，无游玩时长", async ({ page }) => {
    await page.goto("/timeline");
    await expect(page.locator(".timeline-event-card", { hasText: "G1 多版本游戏" }).first()).toBeVisible();
    await expect(page.locator(".timeline-event-card", { hasText: "G3 付费 DLC" }).first()).toBeVisible();
    await expect(page.locator(".timeline-event-card", { hasText: "G2 已卖出游戏" }).first()).toBeVisible();
    const body = (await page.locator("body").textContent()) ?? "";
    expect(body).not.toContain("游玩时长");
    expect(body).not.toContain("/ 小时");
  });

  test("回收站：软删除游戏进入游戏组并可恢复", async ({ page }) => {
    // 通过 API 软删除 G7（仅愿望单，不干扰金额断言）
    const games = await page.request.get("/api/games");
    const body = await games.json();
    const game = Array.isArray(body) ? body.find((g: { title: string }) => g.title === "G7 愿望单游戏") : null;
    test.skip(!game, "fixture 未包含 G7，跳过回收站流程");
    const trash = await page.request.patch(`/api/games/${game.id}`, {
      data: { action: "trash" }
    });
    expect(trash.ok()).toBeTruthy();

    await page.goto("/trash");
    await expect(page.locator(".trash-game-section")).toBeVisible();
    const row = page.locator(".trash-game-row", { hasText: "G7 愿望单游戏" });
    await expect(row).toBeVisible();

    // 恢复
    await row.getByRole("button", { name: "恢复" }).click();
    await expect(page.locator(".trash-game-row", { hasText: "G7 愿望单游戏" })).toHaveCount(0);
  });

  test("API 流程：创建档案 → 添加版本 → 愿望转购入 → 卖出", async ({ page }) => {
    const suffix = Date.now().toString(36);
    const title = `E2E 流程游戏 ${suffix}`;
    const api = page.request;

    // 1. 创建档案
    const created = await api.post("/api/games", { data: { title, playStatus: "BACKLOG" } });
    expect(created.ok()).toBeTruthy();
    const game = await created.json();
    const gameId = game.id;

    // 2. 添加持有版本（Switch 卡带 300）
    const own = await api.post(`/api/games/${gameId}/ownerships`, {
      data: { platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", paidAmountCny: 300, purchaseDate: "2026-08-01" }
    });
    expect(own.ok()).toBeTruthy();
    const ownership = await own.json();
    const ownershipId = ownership.id;

    // 3. 创建愿望（独立档案）→ 转购入（PUT /wish + POST /wish/acquire）
    const wishGame = await api.post("/api/games", { data: { title: `${title} 愿望` } });
    expect(wishGame.ok()).toBeTruthy();
    const wishGameId = (await wishGame.json()).id;
    const wish = await api.put(`/api/games/${wishGameId}/wish`, {
      data: { priority: "HIGH", targetPrice: 200, targetCurrency: "CNY" }
    });
    expect(wish.ok()).toBeTruthy();
    const acquired = await api.post(`/api/games/${wishGameId}/wish/acquire`, {
      data: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 200, purchaseDate: "2026-08-02" }
    });
    expect(acquired.ok()).toBeTruthy();
    const acquiredBody = await acquired.json();
    expect(acquiredBody.ownership).toBeTruthy();
    expect(acquiredBody.ownership.wishTargetPriceSnapshot).toBe(200);

    // 4. 卖出卡带版本
    const sold = await api.post(`/api/games/${gameId}/ownerships/${ownershipId}/sell`, {
      data: { soldAmountCny: 180, soldDate: "2026-08-10", soldChannel: "闲鱼" }
    });
    expect(sold.ok()).toBeTruthy();

    // 5. 验证：愿望已删除（DELETE 返回 200）
    const removeWish = await api.delete(`/api/games/${wishGameId}/wish`);
    expect(removeWish.status()).toBe(200);
  });
});
