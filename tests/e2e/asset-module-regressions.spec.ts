import { test, expect } from "@playwright/test";

/**
 * 实物资产模块回归：
 * - 保存失败保留输入
 * - 状态入口计数不受当前 status 筛选影响
 * - 无购买日期的展示与排序
 * - 快捷状态操作必须补录日期
 * - 记录抽屉焦点 / Esc / 未保存保护
 * - 390px 窄屏无整页横向溢出
 *
 * 所有写请求在浏览器层拦截，不修改 E2E 数据库。
 */

test("保存失败时保留全部输入并允许重试", async ({ page }) => {
  await page.goto("/assets");
  await page.getByRole("button", { name: "新增资产" }).click();
  const drawer = page.getByRole("dialog", { name: "录入资产" });
  await drawer.waitFor();
  await drawer.getByLabel("名称", { exact: true }).fill("保存失败回归测试");
  await drawer.getByLabel("购买价格").fill("1234.56");
  await drawer.getByRole("button", { name: /^购买日期/ }).click();
  await page.getByRole("button", { name: "今天", exact: true }).click();
  const dateValue = await drawer.locator('input[name="purchaseDate"]').inputValue();
  expect(dateValue).not.toBe("");

  await page.route("**/api/assets", (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 500, json: { error: "测试：保存失败" } })
    : route.continue());
  await drawer.getByRole("button", { name: "保存", exact: true }).click();
  await expect(drawer.getByRole("alert")).toHaveText("测试：保存失败");
  await expect(drawer.getByLabel("名称", { exact: true })).toHaveValue("保存失败回归测试");
  await expect(drawer.getByLabel("购买价格")).toHaveValue("1234.56");
  await expect(drawer.locator('input[name="purchaseDate"]')).toHaveValue(dateValue);
  await expect(drawer).toBeVisible();
  await page.unroute("**/api/assets");
});

test("状态入口计数保留其他筛选条件，总数来自接口", async ({ page }) => {
  await page.goto("/assets");
  const statusGroup = page.getByRole("group", { name: "按状态筛选" });
  await expect(statusGroup).toContainText("服役中 2");
  await expect(statusGroup).toContainText("已退役 1");
  await expect(statusGroup).toContainText("已卖出 1");

  await page.getByRole("button", { name: /只看服役中/ }).click();
  await expect(statusGroup).toContainText("已卖出 1");
  await expect(page.locator(".toolbar-result-count")).toContainText("共 2 条记录");
});

test("无购买日期的资产显示待补充且日均排序置后", async ({ page }) => {
  await page.goto("/assets");
  const card = page.locator(".asset-card").filter({ hasText: "E 无日期资产" });
  await expect(card).toContainText("待补充购买日期");
  await expect(card).toContainText("—");

  await page.locator(".toolbar-view-actions .custom-select-trigger").click();
  await page.getByRole("option", { name: "日均最低" }).click();
  const names = page.locator(".asset-card .asset-card-title-new");
  await expect(names.last()).toHaveText("E 无日期资产");
});

test("快捷退役先补录日期，提交 status 与 retiredDate", async ({ page }) => {
  let payload: Record<string, unknown> | null = null;
  await page.route("**/api/assets/*", (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    payload = route.request().postDataJSON();
    return route.fulfill({ status: 200, json: { ok: true } });
  });

  await page.goto("/assets");
  await page.locator(".asset-card:has(.status-badge-capsule.active) .asset-card-menu-btn").first().click();
  await page.getByRole("menuitem", { name: "设为已退役" }).click();
  const drawer = page.getByRole("dialog", { name: "设为已退役" });
  await expect(drawer.locator(".seesum-date-trigger")).not.toHaveText("选择日期");
  await drawer.getByRole("button", { name: "保存退役" }).click();
  await expect.poll(() => payload).not.toBeNull();
  expect(payload).toMatchObject({ action: "status", status: "RETIRED" });
  expect(String(payload!.retiredDate)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await page.unroute("**/api/assets/*");
});

test("记录抽屉焦点进入弹层，Esc 与未保存确认行为一致", async ({ page }) => {
  await page.goto("/assets/asset-a");
  await page.getByRole("button", { name: "添加记录" }).click();
  await page.getByRole("menuitem", { name: "添加附加项" }).click();
  const drawer = page.getByRole("dialog", { name: "添加附加项" });
  await expect(drawer).toBeVisible();

  const focusInside = () => page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="添加附加项"]');
    return Boolean(dialog && dialog.contains(document.activeElement));
  });
  await expect.poll(focusInside).toBe(true);
  for (let index = 0; index < 5; index += 1) {
    await page.keyboard.press("Tab");
    expect(await focusInside()).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  // 关闭后焦点回到「添加记录」触发按钮。
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent?.includes("添加记录") ?? false)).toBe(true);

  await page.getByRole("button", { name: "添加记录" }).click();
  await page.getByRole("menuitem", { name: "添加附加项" }).click();
  await drawer.getByLabel("名称").fill("未保存测试");
  await page.keyboard.press("Escape");
  const guard = page.getByRole("alertdialog", { name: "放弃未保存的修改" });
  await expect(guard).toBeVisible();
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => {
    const dialog = document.querySelector('[role="alertdialog"][aria-label="放弃未保存的修改"]');
    return Boolean(dialog && dialog.contains(document.activeElement));
  })).toBe(true);
  await guard.getByRole("button", { name: "继续编辑" }).click();
  await expect.poll(() => page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="添加附加项"]');
    return Boolean(dialog && dialog.contains(document.activeElement) && document.activeElement !== document.body);
  })).toBe(true);
  await expect(drawer.getByLabel("名称")).toHaveValue("未保存测试");
  await page.keyboard.press("Escape");
  await guard.getByRole("button", { name: "放弃修改" }).click();
  await expect(drawer).toHaveCount(0);

  // 非原生表单控件（类型按钮、计入成本开关）也要被未保存检测覆盖。
  await page.getByRole("button", { name: "添加记录" }).click();
  await page.getByRole("menuitem", { name: "添加附加项" }).click();
  await drawer.getByRole("radio", { name: "保护", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(guard).toBeVisible();
  await guard.getByRole("button", { name: "放弃修改" }).click();
  await expect(drawer).toHaveCount(0);

  await page.getByRole("button", { name: "添加记录" }).click();
  await page.getByRole("menuitem", { name: "添加附加项" }).click();
  await drawer.getByRole("checkbox", { name: "计入资产总投入成本" }).click();
  await page.keyboard.press("Escape");
  await expect(guard).toBeVisible();
  await guard.getByRole("button", { name: "放弃修改" }).click();
  await expect(drawer).toHaveCount(0);

  await page.getByRole("button", { name: "添加记录" }).click();
  await page.getByRole("menuitem", { name: "添加附加项" }).click();
  await drawer.getByRole("button", { name: /^购买日期/ }).click();
  const calendar = page.getByRole("dialog", { name: "购买日期选择器" });
  await expect(calendar).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(calendar).toHaveCount(0);
  await expect(drawer).toBeVisible();
});

test("状态抽屉的卖出价格也触发未保存保护", async ({ page }) => {
  await page.goto("/assets");
  await page.locator(".asset-card:has(.status-badge-capsule.active) .asset-card-menu-btn").first().click();
  await page.getByRole("menuitem", { name: "记录卖出" }).click();
  const drawer = page.getByRole("dialog", { name: "记录卖出" });
  await drawer.getByLabel("卖出价格").fill("123");
  await page.keyboard.press("Escape");
  const guard = page.getByRole("alertdialog", { name: "放弃未保存的修改" });
  await expect(guard).toBeVisible();
  await expect(drawer).toBeVisible();
  await guard.getByRole("button", { name: "放弃修改" }).click();
  await expect(drawer).toHaveCount(0);
});

test("390px 窄屏摘要不挤压，列表只在表格内部横向滚动", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assets");
  await expect.poll(() => page.evaluate(() => ({
    inner: window.innerWidth,
    doc: document.documentElement.scrollWidth
  }))).toMatchObject({ inner: 390 });
  const cardMetrics = await page.evaluate(() => ({
    inner: window.innerWidth,
    doc: document.documentElement.scrollWidth,
    statusHeight: document.querySelector(".overview-bar-status-text")?.getBoundingClientRect().height ?? 0
  }));
  expect(cardMetrics.doc).toBeLessThanOrEqual(cardMetrics.inner + 1);
  expect(cardMetrics.statusHeight).toBeLessThan(26);

  await page.getByRole("button", { name: "列表" }).click();
  const listMetrics = await page.evaluate(() => {
    const scroll = document.querySelector(".asset-table-scroll");
    return {
      inner: window.innerWidth,
      doc: document.documentElement.scrollWidth,
      local: scroll ? scroll.scrollWidth > scroll.clientWidth + 1 : false
    };
  });
  expect(listMetrics.doc).toBeLessThanOrEqual(listMetrics.inner + 1);
  expect(listMetrics.local).toBe(true);
});