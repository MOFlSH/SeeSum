import { test, expect } from "@playwright/test";

test("subscription overview distinguishes paid amounts, cost equivalents and future payments", async ({ page }) => {
  await page.goto("/subscriptions");
  const overview = page.locator(".subscription-overview-bar");
  await expect(overview).toContainText("当前服务月均折算");
  await expect(overview).toContainText("本年实际支付");
  await expect(overview).toContainText("累计已记录付款");
  await expect(overview).toContainText("未来 30 天预计付款");
  await expect(overview).toContainText("不代表未来扣费");
});

test("new subscription only creates a first payment after explicit confirmation", async ({ page }) => {
  await page.goto("/subscriptions");
  await page.getByRole("button", { name: "新增订阅", exact: true }).click();
  const paymentCheckbox = page.getByRole("checkbox", { name: /同时记录一笔已付款/ });
  await expect(paymentCheckbox).not.toBeChecked();
  await page.locator('input[name="name"]').fill("付款确认测试");
  await page.locator('input[name="price"]').fill("50");
  await paymentCheckbox.check();
  await expect(page.locator('input[name="firstBillDate"]')).not.toHaveValue("");
  // Capture the real form payload without creating invented financial records.
  await page.route("**/api/assets", route => route.fulfill({ json: { id: "payment-confirmation-preview" } }));
  const requestPromise = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/api/assets");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  const payload = (await requestPromise).postDataJSON();
  expect(payload.createInitialBill).toBe(true);
  expect(payload.firstBillDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(payload.renewalPrice).toBeNull();
});
