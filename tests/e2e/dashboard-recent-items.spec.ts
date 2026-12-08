import { test, expect } from "@playwright/test";
import Database from "better-sqlite3";
import path from "node:path";

const prefix = "近期事项 E2E ";
let db: Database.Database;
let assetStatuses: { id: string; status: string }[];
let reminderStatuses: { id: string; status: string }[];

function dateIn(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

test.beforeAll(() => {
  const databasePath = path.resolve((process.env.DATABASE_URL ?? "").replace(/^file:/, ""));
  if (path.basename(databasePath) !== "seesum-e2e.db") throw new Error("近期事项测试只允许使用隔离 E2E 数据库");
  db = new Database(databasePath);
  db.pragma("foreign_keys = ON");
  assetStatuses = db.prepare("SELECT id, status FROM Asset").all() as typeof assetStatuses;
  reminderStatuses = db.prepare("SELECT id, status FROM Reminder").all() as typeof reminderStatuses;
  db.prepare("UPDATE Asset SET status = 'RETIRED'").run();
  db.prepare("UPDATE Reminder SET status = 'DONE'").run();
});

test.afterAll(() => {
  if (!db) return;
  db.transaction(() => {
    db.prepare("DELETE FROM Reminder WHERE title LIKE ?").run(`${prefix}%`);
    db.prepare("DELETE FROM Asset WHERE name LIKE ?").run(`${prefix}%`);
    const restoreAsset = db.prepare("UPDATE Asset SET status = ? WHERE id = ?");
    assetStatuses?.forEach(row => restoreAsset.run(row.status, row.id));
    const restoreReminder = db.prepare("UPDATE Reminder SET status = ? WHERE id = ?");
    reminderStatuses?.forEach(row => restoreReminder.run(row.status, row.id));
  })();
  db.close();
});

test("quiet dashboard collapses old warranties and shows the next real event", async ({ page, request }) => {
  for (const [name, days] of [["旧平板", -300], ["下一项手表", 32]] as const) {
    const response = await request.post("/api/assets", { data: { name: prefix + name, price: 0, status: "ACTIVE", isSubscription: false, warrantyExpireDate: dateIn(days) } });
    expect(response.ok()).toBe(true);
  }
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "近期事项" });
  await expect(panel).toContainText("未来 30 天暂无到期或待办事项");
  await expect(panel).toContainText(prefix + "下一项手表");
  await expect(panel).toContainText("还有 32 天");
  await expect(panel.locator(".dashboard-recent-item")).toHaveCount(0);
  const history = panel.locator("details");
  await expect(history).not.toHaveAttribute("open", "");
  await history.locator("summary").click();
  await expect(history).toHaveAttribute("open", "");
  await expect(history.getByText(prefix + "旧平板", { exact: true })).toBeVisible();
  expect(db.prepare("SELECT COUNT(*) n FROM Asset WHERE name = ?").get(prefix + "旧平板")).toEqual({ n: 1 });
});

test("home reminder creation and completion persist, and a failed completion keeps the item", async ({ page, request }) => {
  const title = prefix + "检查相机";
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "近期事项" });
  await panel.getByRole("button", { name: "添加提醒" }).click();
  const drawer = page.getByRole("dialog", { name: "新建提醒", exact: true });
  await drawer.getByRole("textbox", { name: /标题/ }).fill(title);
  const responsePromise = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/reminders");
  await drawer.getByRole("button", { name: "创建提醒", exact: true }).click();
  const record = await (await responsePromise).json();
  await expect(panel.getByText(title, { exact: true })).toBeVisible();
  await page.route(`**/api/reminders/${record.id}`, route => route.request().method() === "PATCH"
    ? route.fulfill({ status: 500, json: { error: "测试：未能保存" } }) : route.continue());
  await panel.getByRole("button", { name: `完成「${title}」`, exact: true }).click();
  await expect(panel.getByRole("alert")).toHaveText("测试：未能保存");
  expect((await (await request.get(`/api/reminders/${record.id}`)).json()).status).toBe("OPEN");
  await page.unroute(`**/api/reminders/${record.id}`);
  await panel.getByRole("button", { name: `完成「${title}」`, exact: true }).click();
  await expect(panel.getByText(title, { exact: true })).toHaveCount(0);
  await page.reload();
  expect((await (await request.get(`/api/reminders/${record.id}`)).json()).status).toBe("DONE");
  await expect(panel.getByText(title, { exact: true })).toHaveCount(0);
});

test("a reminder can be rescheduled through the shared calendar drawer", async ({ page, request }) => {
  const title = prefix + "设备维护改期";
  const record = await (await request.post("/api/reminders", { data: { title, date: dateIn(0) } })).json();
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "近期事项" });
  await panel.getByRole("button", { name: `修改「${title}」提醒日期`, exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "编辑提醒", exact: true });
  await drawer.locator(".seesum-date-trigger").click();
  const calendar = drawer.locator(".seesum-calendar-popover");
  await calendar.getByRole("button", { name: "下个月", exact: true }).click();
  await calendar.locator(".seesum-calendar-grid button:not(.muted)").filter({ hasText: /^1$/ }).click();
  await drawer.getByRole("button", { name: "保存修改", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  const expected = new Date(); expected.setMonth(expected.getMonth() + 1, 1);
  const saved = await (await request.get(`/api/reminders/${record.id}`)).json();
  expect(saved.date.slice(0, 10)).toBe(`${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, "0")}-01`);
  await request.patch(`/api/reminders/${record.id}`, { data: { status: "DONE" } });
});

test("system acknowledgement can be undone and never deletes the asset", async ({ page, request }) => {
  const name = prefix + "刚到期相机";
  const response = await request.post("/api/assets", { data: { name, price: 0, status: "ACTIVE", isSubscription: false, warrantyExpireDate: dateIn(-1) } });
  const asset = await response.json();
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "近期事项" });
  await expect(panel.locator(".dashboard-recent-item")).toContainText("保修已结束");
  await panel.getByRole("button", { name: `已知悉「${name}」`, exact: true }).click();
  await expect(panel.locator(".dashboard-recent-item")).toHaveCount(0);
  await panel.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(panel.locator(".dashboard-recent-item")).toHaveCount(1);
  expect((await request.get(`/api/assets/${asset.id}`)).ok()).toBe(true);
});

test("a payment can be recorded from home using the existing drawer", async ({ page, request }) => {
  const name = prefix + "续费服务";
  const response = await request.post("/api/assets", { data: { name, price: 20, status: "active", isSubscription: true,
    billingCycle: "MONTHLY", renewalPrice: 25, nextRenewalDate: dateIn(2), serviceExpiresAt: dateIn(2) } });
  expect(response.ok()).toBe(true);
  const subscription = await response.json();
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "近期事项" });
  await panel.getByRole("button", { name: `记录「${name}」付款`, exact: true }).click();
  await expect(page.getByRole("dialog", { name: "记录扣费", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "记录扣费", exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: `记录「${name}」付款`, exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "记录扣费", exact: true });
  await drawer.locator('input[name="amount"]').fill("25");
  await drawer.getByRole("button", { name: "记录扣费", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  const saved = await (await request.get(`/api/subscriptions/${subscription.id}`)).json();
  expect(saved.metrics.totalSpent).toBe(25);
});

test("the panel caps current items at four and exposes the remaining count", async ({ page, request }) => {
  for (let index = 0; index < 5; index += 1) {
    const response = await request.post("/api/reminders", { data: { title: `${prefix}待办 ${index}`, date: dateIn(index) } });
    expect(response.ok()).toBe(true);
  }
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "近期事项" });
  await expect(panel.locator(".dashboard-recent-item")).toHaveCount(4);
  await expect(panel.getByRole("link", { name: /还有 \d+ 条事项/ })).toBeVisible();
});
