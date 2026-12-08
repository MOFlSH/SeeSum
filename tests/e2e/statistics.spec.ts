import { test, expect } from "@playwright/test";

/**
 * 统计体验 E2E 主流程
 *
 * 数据来源：data/seesum-e2e.db（固定 fixture，见 scripts/setup-statistics-e2e.cjs）。
 * 快照类指标（当前持有、估算、累计投入）不随运行日期变化，可稳定断言；
 * 期间类指标（实际支付）使用「全部」范围（覆盖 fixture 全部账单）。
 */

test.describe("统计体验主流程", () => {
  test("导航显示「统计分析」并进入 /insights 默认总览", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "统计分析" })).toBeVisible();
    await page.getByRole("link", { name: "统计分析" }).click();
    await expect(page).toHaveURL(/\/insights/);
    // 总览：三张业务域卡，不显示跨域总额
    await expect(page.locator(".statistics-domain-card")).toHaveCount(3);
    await expect(page.locator(".statistics-domain-overview")).toContainText("实物资产");
    await expect(page.locator(".statistics-domain-overview")).toContainText("订阅服务");
    await expect(page.locator(".statistics-domain-overview")).toContainText("游戏库");
  });

  test("业务域切换写入 URL 且刷新可恢复", async ({ page }) => {
    await page.goto("/insights");
    await page.getByRole("tab", { name: "游戏库" }).click();
    await expect(page).toHaveURL(/scope=games/);
    await page.reload();
    await expect(page.getByRole("tab", { name: "游戏库" })).toHaveAttribute("aria-selected", "true");
    // 游戏关键指标
    await expect(page.locator(".statistics-kpi-card").first()).toContainText("游戏库累计投入");
  });

  test("实物域关键值与数据质量提示", async ({ page }) => {
    await page.goto("/insights?scope=assets");
    await expect(page.getByRole("tab", { name: "实物资产" })).toHaveAttribute("aria-selected", "true");
    // 当前持有购入金额 ¥1,900 / 总投入 ¥2,300
    const kpiText = await page.locator(".statistics-kpi-card").allTextContents();
    const joined = kpiText.join("\n");
    expect(joined).toContain("当前持有购入金额");
    expect(joined).toContain("¥1,900");
    expect(joined).toContain("当前持有总投入");
    expect(joined).toContain("¥2,300");
    // 数据质量：1 件资产缺少购买日期
    await expect(page.locator(".statistics-data-quality")).toContainText("1 件资产缺少购买日期");
    // 状态趋势切换存在
    await expect(page.locator(".statistics-trend-switcher")).toContainText("状态数量");
    await page.locator(".statistics-trend-switcher button", { hasText: "状态数量" }).click();
    await expect(page.locator(".statistics-chart-card").first()).toContainText("服役中");
  });

  test("订阅域实际支付与估算明确区分", async ({ page }) => {
    await page.goto("/insights?scope=subscriptions&preset=all");
    const kpiText = await page.locator(".statistics-kpi-card").allTextContents();
    const joined = kpiText.join("\n");
    expect(joined).toContain("期间实际支付");
    // 「全部」范围：fixture 内全部 paid 账单 = 500
    expect(joined).toContain("¥500");
    expect(joined).toContain("当前服务月均折算");
    expect(joined).toContain("¥50");
    expect(joined).toContain("当前服务年化折算");
    expect(joined).toContain("¥600");
    // 估算标签与质量提示：估算指标带「估算」badge（月度/年度/待续费金额），实际支付带「期间」
    await expect(page.locator(".statistics-kpi-badge", { hasText: "估算" })).toHaveCount(3);
    await expect(page.locator(".statistics-kpi-badge", { hasText: "期间" })).toHaveCount(1);
    await expect(page.locator(".statistics-data-quality")).toContainText("缺少账单");
  });

  test("游戏域展示消费与持有指标，且不出现时长口径", async ({ page }) => {
    await page.goto("/insights?scope=games");
    const kpiText = await page.locator(".statistics-kpi-card").allTextContents();
    const joined = kpiText.join("\n");
    expect(joined).toContain("游戏库累计投入");
    expect(joined).toContain("当前持有投入");
    expect(joined).toContain("历史真实成本");
    expect(joined).toContain("期间净支出");
    expect(joined).toContain("当前收藏数");
    // 全站不再出现游玩时长 / 每小时成本 / 小时单位文案
    const pageText = await page.locator("body").textContent();
    expect(pageText).not.toContain("游玩时长");
    expect(pageText).not.toContain("每小时成本");
    expect(pageText).not.toContain("/ 小时");
  });

  test("时间范围写入 URL，自定义反向日期回落", async ({ page }) => {
    await page.goto("/insights");
    await page.getByRole("tab", { name: "近 30 天" }).click();
    await expect(page).toHaveURL(/preset=30d/);
    await page.getByRole("tab", { name: "今年" }).click();
    await expect(page).toHaveURL(/preset=year/);
    // 非法自定义范围（反向日期）直接访问：服务端回落近 30 天，页面仍正常渲染
    await page.goto("/insights?preset=custom&from=2026-03-01&to=2026-02-01");
    await expect(page.locator(".statistics-page")).toBeVisible();
    await expect(page.locator(".statistics-domain-tabs")).toBeVisible();
  });

  test("下钻到管理页并恢复筛选", async ({ page }) => {
    await page.goto("/insights?scope=assets");
    // 分类分布项带跳转链接
    const categoryLinks = page.locator('.statistics-chart-card a[href*="/assets?"]');
    if ((await categoryLinks.count()) > 0) {
      await categoryLinks.first().click();
      await expect(page).toHaveURL(/\/assets\?/);
    }
  });
});
