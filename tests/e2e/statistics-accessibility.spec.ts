import { test, expect } from "@playwright/test";

/**
 * 统计页键盘与可访问性 E2E
 */

test.describe("统计页可访问性", () => {
  test("键盘方向键切换业务域 tabs", async ({ page }) => {
    await page.goto("/insights");
    const tabs = page.getByRole("tab");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    // 焦点移到第一个 tab，按右方向键 → 切到「实物资产」
    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "实物资产" })).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/scope=assets/);
  });

  test("范围按钮可用 Enter 触发", async ({ page }) => {
    await page.goto("/insights");
    const button = page.getByRole("tab", { name: "近 90 天" });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/preset=90d/);
  });

  test("图标与交互控件具备可读名称", async ({ page }) => {
    await page.goto("/insights");
    // 业务域 tabs：总览 / 实物资产 / 订阅服务 / 游戏库
    const tabs = page.locator(".statistics-domain-tabs [role='tab']");
    await expect(tabs).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      const name = await tabs.nth(i).textContent();
      expect(name?.trim().length).toBeGreaterThan(0);
    }
  });

  test("360px 视口无页面级横向溢出", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/insights");
    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    expect(hasOverflow).toBe(false);
  });

  test("暗色主题下关键元素可见", async ({ page }) => {
    await page.goto("/insights");
    await expect(page.locator(".statistics-page")).toBeVisible();
    // 总览页使用业务域卡片
    await expect(page.locator(".statistics-domain-card").first()).toBeVisible();
  });
});

test.describe("游戏时长口径全局清除", () => {
  const pages = ["/", "/games", "/games/game-multi", "/insights?scope=games", "/timeline"];
  const forbidden = ["游玩时长", "每小时成本", "时长最高", "值得保留", "后悔"];

  for (const path of pages) {
    test(`${path} 不出现时长 / 购买结论文案`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      const body = (await page.locator("body").textContent()) ?? "";
      for (const word of forbidden) {
        expect(body, `「${word}」不应出现在 ${path}`).not.toContain(word);
      }
    });
  }
});
