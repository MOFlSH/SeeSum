import { test, expect, type Locator } from "@playwright/test";

async function expectAligned(group: Locator, selector = '[aria-pressed="true"], [aria-selected="true"]') {
  await expect(group).toHaveAttribute("data-motion-ready", "true");
  await expect.poll(() => group.evaluate((element, selectedSelector) => {
    const selected = element.querySelector(selectedSelector)!;
    const indicator = element.querySelector(".moving-pill-indicator")!;
    const a = selected.getBoundingClientRect();
    const b = indicator.getBoundingClientRect();
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
  }, selector)).toBeLessThan(1.5);
}

test.use({ viewport: { width: 1440, height: 1000 }, contextOptions: { reducedMotion: "no-preference" } });

test("desktop sidebar reverses without a jump, settles and restores its saved size", async ({ page }) => {
  await page.goto("/");
  await expectAligned(page.locator(".nav-list"), ".nav-item.active");
  const continuity = await page.evaluate(async () => {
    const button = document.querySelector<HTMLButtonElement>(".sidebar-collapse-toggle")!;
    const content = document.querySelector<HTMLElement>(".main-area-container")!;
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    await new Promise(requestAnimationFrame);
    const animation = content.getAnimations()[0];
    animation.pause();
    animation.currentTime = 70;
    const before = content.getBoundingClientRect().left;
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    const after = content.getBoundingClientRect().left;
    return Math.abs(before - after);
  });
  expect(continuity).toBeLessThan(1.5);
  const toggle = page.locator(".sidebar-collapse-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.dispatchEvent("click", { detail: 1 });
  await expect(page.locator(".app-shell")).not.toHaveAttribute("data-sidebar-moving");
  expect(await page.locator(".sidebar").evaluate(element => element.getBoundingClientRect().width)).toBe(78);
  await expectAligned(page.locator(".nav-list"), ".nav-item.active");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expectAligned(page.locator(".nav-list"), ".nav-item.active");
});

test("pill background retargets from its visible position and follows different label widths", async ({ page }) => {
  await page.goto("/");
  const group = page.getByRole("group", { name: "趋势业务域" });
  await expectAligned(group);
  const continuity = await group.evaluate(async (element) => {
    const buttons = element.querySelectorAll<HTMLButtonElement>("button");
    const indicator = element.querySelector<HTMLElement>(".moving-pill-indicator")!;
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    buttons[2].click();
    await new Promise(requestAnimationFrame);
    const animation = indicator.getAnimations()[0];
    animation.pause();
    animation.currentTime = 45;
    const before = indicator.getBoundingClientRect();
    buttons[1].click();
    await new Promise<void>(resolve => queueMicrotask(resolve));
    const after = indicator.getBoundingClientRect();
    return Math.max(Math.abs(before.x - after.x), Math.abs(before.width - after.width));
  });
  expect(continuity).toBeLessThan(1.5);
  await expectAligned(group);
  await group.getByRole("button", { name: "游戏净支出" }).click();
  await expectAligned(group);
  await group.getByRole("button", { name: "实物", exact: true }).click();
  await expectAligned(group);
});

test("visible navigation entries retain their click targets throughout collapse and expansion", async ({ page }) => {
  await page.goto("/");
  await expectAligned(page.locator(".nav-list"), ".nav-item.active");
  const mismatches = await page.evaluate(async () => {
    const mismatches: string[] = [];
    for (let direction = 0; direction < 2; direction++) {
      document.querySelector(".sidebar-collapse-toggle")!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      await new Promise(requestAnimationFrame);
      document.getAnimations().filter(animation => {
        const target = (animation.effect as KeyframeEffect).target as HTMLElement;
        return target.closest(".sidebar");
      }).forEach(animation => { animation.pause(); animation.currentTime = 60; });
      document.querySelectorAll(".nav-item > .icon").forEach(icon => {
        const box = icon.getBoundingClientRect();
        const expected = icon.closest("a")!.getAttribute("href");
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest("a.nav-item")?.getAttribute("href");
        if (expected !== hit) mismatches.push(`${direction}: ${expected} hit ${hit}`);
      });
    }
    return mismatches;
  });
  expect(mismatches).toEqual([]);
});

test("keyboard switches controls immediately with focus intact", async ({ page }) => {
  await page.goto("/assets");
  const group = page.getByRole("group", { name: "资产视图" });
  const list = group.getByRole("button", { name: "列表" });
  await expectAligned(group);
  await list.focus();
  await list.press("Enter");
  await expect(list).toBeFocused();
  await expect(list).toHaveAttribute("aria-pressed", "true");
  await expectAligned(group);
  expect(await group.locator(".moving-pill-indicator").evaluate(element => element.getAnimations().length)).toBe(0);
  const toggle = page.locator(".sidebar-collapse-toggle");
  await toggle.focus();
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".app-shell")).not.toHaveAttribute("data-sidebar-moving");
});

test("reduced motion keeps sidebar and pill selections immediate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expectAligned(page.locator(".nav-list"), ".nav-item.active");
  await page.locator(".sidebar-collapse-toggle").click();
  await expect(page.locator(".app-shell")).not.toHaveAttribute("data-sidebar-moving");
  const group = page.getByRole("group", { name: "趋势业务域" });
  await group.getByRole("button", { name: "游戏净支出" }).click();
  await expectAligned(group);
  expect(await page.evaluate(() => document.getAnimations().filter(animation => {
    const target = (animation.effect as KeyframeEffect).target as HTMLElement;
    return target.matches(".sidebar-surface, .main-area-container, .moving-pill-indicator");
  }).length)).toBe(0);
});

test("selection stays aligned through navigation, responsive reflow and horizontal scrolling", async ({ page }) => {
  await page.goto("/insights?scope=assets");
  const tabs = page.getByRole("tablist", { name: "统计业务域" });
  await tabs.getByRole("tab", { name: "订阅服务" }).click();
  await expect(page).toHaveURL(/scope=subscriptions/);
  await expectAligned(tabs);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAligned(tabs);
  await tabs.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  await expectAligned(tabs);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expectAligned(tabs);
  await page.getByRole("link", { name: "游戏库", exact: true }).click();
  await expect(page).toHaveURL(/\/games/);
  await expectAligned(page.locator(".nav-list"), ".nav-item.active");
  await expectAligned(page.getByRole("tablist", { name: "游戏库视图" }));
  const view = page.getByRole("group", { name: "视图切换" });
  await view.getByRole("button", { name: "表格视图" }).click();
  await expectAligned(view);
});

test("mobile drawer keeps focus containment and restores focus on close", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "打开导航菜单" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const close = page.locator(".sidebar-close");
  await expect(close).toBeFocused();
  expect(await page.locator("#main-content").evaluate(element => (element as HTMLElement).inert)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test("editing a scrolled asset opens a viewport drawer above the navigation", async ({ page }) => {
  await page.goto("/assets/asset-a");
  const edit = page.getByRole("button", { name: "编辑资产", exact: true });
  await expect(edit).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, 600));
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  // Keep the page scrolled as in the reported failure, instead of auto-scrolling to the button.
  await edit.evaluate(element => {
    const button = element as HTMLButtonElement;
    button.focus({ preventScroll: true });
    button.click();
  });
  const dialog = page.getByRole("dialog", { name: "修改资产", exact: true });
  await expect(dialog).toBeVisible();
  const bounds = await dialog.evaluate(element => {
    const box = element.getBoundingClientRect();
    return {
      top: box.top, left: box.left, width: box.width, height: box.height,
      viewportWidth: innerWidth, viewportHeight: innerHeight,
      coversNavigation: document.elementFromPoint(20, 100)?.closest('[role="dialog"]') === element,
      root: element.parentElement?.tagName,
    };
  });
  expect(bounds).toMatchObject({ top: 0, left: 0, width: bounds.viewportWidth, height: bounds.viewportHeight, coversNavigation: true, root: "BODY" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
});

test("drawers opened during sidebar motion retain viewport positioning", async ({ page }) => {
  await page.goto("/assets");
  await expectAligned(page.locator(".nav-list"), ".nav-item.active");
  await page.locator(".sidebar-collapse-toggle").dispatchEvent("click", { detail: 1 });
  await page.getByRole("button", { name: "新增资产", exact: true }).dispatchEvent("click");
  const dialog = page.getByRole("dialog", { name: "录入资产", exact: true });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(element => {
    const box = element.getBoundingClientRect();
    return box.top === 0 && box.left === 0 && box.width === innerWidth && box.height === innerHeight;
  })).toBe(true);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("subscription detail pills stay aligned when scrolled and its drawers escape the page container", async ({ page }) => {
  await page.goto("/assets/sub-s1");
  const tabs = page.getByRole("tablist", { name: "订阅详情" });
  await expectAligned(tabs);
  await page.getByRole("button", { name: "编辑订阅", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "修改软件服务", exact: true });
  await expect(editor).toBeVisible();
  expect(await editor.evaluate(element => element.parentElement?.tagName)).toBe("BODY");
  await page.keyboard.press("Escape");
  await tabs.getByRole("tab", { name: /账单记录/ }).click();
  await expectAligned(tabs);
  await page.getByRole("tabpanel", { name: /账单记录/ }).getByRole("button", { name: "记录扣费", exact: true }).click();
  const bill = page.getByRole("dialog", { name: "记录扣费", exact: true });
  await expect(bill).toBeVisible();
  expect(await bill.evaluate(element => {
    const overlay = element.closest(".record-drawer-backdrop")!;
    const box = overlay.getBoundingClientRect();
    return overlay.parentElement?.tagName === "BODY" && box.top === 0 && box.left === 0 && box.height === innerHeight;
  })).toBe(true);
  await bill.getByRole("button", { name: "关闭", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await tabs.getByRole("tab", { name: "凭证与备注" }).click();
  await expectAligned(tabs);
  await tabs.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  await expectAligned(tabs);
});
