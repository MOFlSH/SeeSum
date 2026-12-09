import { test, expect, type APIRequestContext } from "@playwright/test";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

const createdIds: string[] = [];

test.afterEach(async () => {
  const url = (process.env.DATABASE_URL ?? "file:./data/seesum-e2e.db").replace(/^file:/, "");
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: path.resolve(url) }) });
  try { await db.game.deleteMany({ where: { id: { in: createdIds.splice(0) } } }); }
  finally { await db.$disconnect(); }
});

async function setup(request: APIRequestContext, secondVersion = false) {
  const response = await request.post("/api/games", { data: { title: `DLC 记录验证 ${Date.now()}`, playStatus: "PLAYING" } });
  expect(response.ok()).toBeTruthy();
  const game = await response.json();
  createdIds.push(game.id);
  const first = await request.post(`/api/games/${game.id}/ownerships`, { data: { platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED", paidAmountCny: 100 } });
  expect(first.ok()).toBeTruthy();
  const ownership = await first.json();
  let second;
  if (secondVersion) {
    const response = await request.post(`/api/games/${game.id}/ownerships`, { data: { platform: "Steam", mediaFormat: "DIGITAL", acquisitionType: "PURCHASED", paidAmountCny: 100 } });
    expect(response.ok()).toBeTruthy();
    second = await response.json();
  }
  return { game, ownership, second };
}

async function total(request: APIRequestContext, id: string) {
  const response = await request.get(`/api/games/${id}`);
  expect(response.ok()).toBeTruthy();
  return (await response.json()).summary.totalInvested;
}

test("DLC 必填金额、原币配对、记录及删除撤销完整恢复成本", async ({ page }) => {
  const { game } = await setup(page.request);
  await page.goto(`/games/${game.id}`);
  await page.getByRole("button", { name: "记录内容", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "记录追加内容", exact: true });
  await expect(dialog.locator(".game-addon-ownership-context")).toContainText("Switch");
  await dialog.getByLabel("名称 *", { exact: true }).fill("测试扩展包");
  await dialog.getByRole("button", { name: "记录内容", exact: true }).click();
  await expect(dialog.getByText("请填写实际支付金额；没有付款时请选择对应的获得方式。", { exact: true })).toBeVisible();
  await dialog.locator('[name="paidAmountCny"]').fill("50");
  await dialog.locator("summary").click();
  await dialog.locator('[name="originalAmount"]').fill("10");
  await dialog.getByRole("button", { name: "记录内容", exact: true }).click();
  await expect(dialog.getByText("原币金额与三位币种代码需同时填写。", { exact: true })).toBeVisible();
  await dialog.locator('[name="originalCurrency"]').fill("usd");
  await dialog.getByRole("button", { name: "记录内容", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const row = page.locator(".game-addon-row").filter({ hasText: "测试扩展包" });
  await expect(row).toContainText("单独购买");
  await expect.poll(() => total(page.request, game.id)).toBe(150);
  await expect(page.getByRole("definition").filter({ hasText: "50" }).first()).toBeVisible();
  await row.getByRole("button", { name: "移除追加内容：测试扩展包", exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(() => total(page.request, game.id)).toBe(100);
  await page.getByRole("button", { name: "撤销移除：测试扩展包", exact: true }).click();
  await expect(row).toBeVisible();
  await expect.poll(() => total(page.request, game.id)).toBe(150);
});

test("版本附送内容无单独付款，可改归属且不重复计入成本", async ({ page }) => {
  const { game, ownership, second } = await setup(page.request, true);
  await page.goto(`/games/${game.id}`);
  const firstBlock = page.locator(".game-ownership-block").filter({ has: page.getByRole("button", { name: "编辑持有版本：Nintendo Switch", exact: true }) });
  await firstBlock.getByRole("button", { name: "记录内容", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "记录追加内容", exact: true });
  await dialog.locator('[name="name"]').fill("豪华版附送内容");
  await dialog.getByRole("button", { name: /^获得方式，/ }).click();
  await dialog.getByRole("option", { name: "版本包含", exact: true }).click();
  await expect(dialog.locator('[name="paidAmountCny"]')).toHaveCount(0);
  await expect(dialog.getByRole("status")).toContainText("不重复计入成本");
  await dialog.getByRole("button", { name: "记录内容", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  let row = firstBlock.locator(".game-addon-row").filter({ hasText: "豪华版附送内容" });
  await expect(row).toContainText("版本包含");
  await expect.poll(() => total(page.request, game.id)).toBe(200);
  await row.getByRole("button", { name: "编辑追加内容：豪华版附送内容", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "编辑追加内容", exact: true });
  await dialog.getByRole("button", { name: /^归属版本，/ }).click();
  await dialog.getByRole("option", { name: /Steam/ }).click();
  await dialog.getByRole("button", { name: "保存修改", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(firstBlock.locator(".game-addon-row")).toHaveCount(0);
  const body = await (await page.request.get(`/api/games/${game.id}`)).json();
  expect(body.ownerships.find((item: { id: string }) => item.id === ownership.id).addOns).toHaveLength(0);
  expect(body.ownerships.find((item: { id: string }) => item.id === second.id).addOns[0]).toMatchObject({ acquisitionType: "VERSION_INCLUDED", paidAmountCny: 0, includeInCost: false });
  expect(body.summary.totalInvested).toBe(200);
});

test("API 拒绝空金额及包含内容收费，撤销接口只接受恢复操作", async ({ request }) => {
  const { game, ownership } = await setup(request);
  const base = `/api/games/${game.id}/ownerships/${ownership.id}/addons`;
  for (const data of [{ name: "空金额" }, { name: "附送收费", acquisitionType: "VERSION_INCLUDED", paidAmountCny: 30 }]) {
    expect((await request.post(base, { data })).status()).toBe(400);
  }
  const created = await request.post(base, { data: { name: "会员内容", acquisitionType: "SUBSCRIPTION", paidAmountCny: 0 } });
  expect(created.ok()).toBeTruthy();
  const addOn = await created.json();
  expect(addOn.includeInCost).toBe(false);
  const endpoint = `${base}/${addOn.id}`;
  expect((await request.delete(endpoint)).ok()).toBeTruthy();
  expect((await request.post(endpoint, { data: { action: "restore", paidAmountCny: 30 } })).status()).toBe(400);
  expect((await request.post(endpoint, { data: { action: "restore" } })).ok()).toBeTruthy();
  expect((await request.post(endpoint, { data: { action: "restore" } })).status()).toBe(404);
});

test("分次退款、更正、移除与撤销同步净成本和使用状态", async ({ page }) => {
  const { game, ownership } = await setup(page.request);
  const response = await page.request.post(`/api/games/${game.id}/ownerships/${ownership.id}/addons`, { data: { name: "可退款扩展包", paidAmountCny: 80, acquisitionType: "PURCHASED", accessStatus: "AVAILABLE", purchaseDate: "2026-01-02" } });
  expect(response.ok()).toBeTruthy();
  const addon = await response.json();
  await page.goto(`/games/${game.id}`);
  const row = page.locator(`#game-addon-${addon.id}`);
  await row.getByRole("button", { name: "退款记录：可退款扩展包", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "退款记录", exact: true });
  await drawer.locator('[name="refundAmountCny"]').fill("81");
  await drawer.getByRole("button", { name: "记录退款", exact: true }).click();
  await expect(drawer.getByRole("alert")).toContainText("不超过");
  await drawer.locator('[name="refundAmountCny"]').fill("30");
  await expect(drawer.getByRole("checkbox")).not.toBeChecked();
  await drawer.getByRole("button", { name: "记录退款", exact: true }).click();
  await expect(drawer.locator("dl > div").filter({ hasText: "可退款" })).toContainText("50");
  await drawer.locator('[name="refundAmountCny"]').fill("50");
  await expect(drawer.getByRole("checkbox")).toBeChecked();
  await drawer.getByRole("button", { name: "记录退款", exact: true }).click();
  await expect(drawer.getByRole("status")).toContainText("已全部退款");
  let detail = await (await page.request.get(`/api/games/${game.id}`)).json();
  let refunds = detail.ownerships[0].addOns[0].refunds;
  expect(refunds).toHaveLength(2);
  expect(detail.summary).toMatchObject({ totalInvested: 180, recovered: 80, realCost: 100 });
  const first = refunds.find((item: { amountCny: number }) => item.amountCny === 30);
  const ending = refunds.find((item: { endsAccess: boolean }) => item.endsAccess);
  await drawer.locator(`[data-refund-id="${first.id}"]`).getByRole("button", { name: /^编辑退款：/ }).click();
  await drawer.locator('[name="refundAmountCny"]').fill("25");
  await drawer.getByRole("button", { name: "保存修改", exact: true }).click();
  await expect(drawer.locator("dl > div").filter({ hasText: "可退款" })).toContainText("5");
  await drawer.locator(`.game-addon-refund-record[data-refund-id="${ending.id}"]`).getByRole("button", { name: /^移除退款：/ }).click();
  await expect(drawer.locator(`.game-addon-undo[data-refund-id="${ending.id}"]`).getByRole("button", { name: /^撤销移除退款：/ })).toBeVisible();
  await drawer.locator(`.game-addon-undo[data-refund-id="${ending.id}"]`).getByRole("button", { name: /^撤销移除退款：/ }).click();
  await expect(drawer.locator(`.game-addon-refund-record[data-refund-id="${ending.id}"]`).getByRole("button", { name: /^移除退款：/ })).toBeVisible();
  await drawer.locator("header").getByRole("button", { name: "关闭", exact: true }).click();
  await expect(row).toContainText("退款后失效");
  detail = await (await page.request.get(`/api/games/${game.id}`)).json();
  expect(detail.summary).toMatchObject({ totalInvested: 180, recovered: 75, realCost: 105 });
  await page.goto(`/timeline?type=gameAddOnRefunded&search=${encodeURIComponent(game.title)}`);
  await expect(page.locator(".timeline-event-card")).toHaveCount(2);
});

test("从季票快捷添加包含内容，整体调整归属并继承失效状态", async ({ page }) => {
  const { game, ownership, second } = await setup(page.request, true);
  const passResponse = await page.request.post(`/api/games/${game.id}/ownerships/${ownership.id}/addons`, { data: { name: "关联测试季票", type: "SeasonPass", paidAmountCny: 90, accessStatus: "AVAILABLE", accessExpiresAt: "2099-01-01" } });
  expect(passResponse.ok()).toBeTruthy(); const pass = await passResponse.json();
  await page.goto(`/games/${game.id}`);
  await page.getByRole("button", { name: "添加季票内容：关联测试季票", exact: true }).click();
  let drawer = page.getByRole("dialog", { name: "记录追加内容", exact: true });
  await expect(drawer.getByRole("button", { name: /^所属季票，/ })).toContainText("关联测试季票");
  await drawer.locator('[name="name"]').fill("季票新章节");
  await drawer.getByRole("button", { name: "记录内容", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  let body = await (await page.request.get(`/api/games/${game.id}`)).json();
  const child = body.ownerships.find((item: { id: string }) => item.id === ownership.id).addOns.find((item: { parentAddOnId: string }) => item.parentAddOnId === pass.id);
  expect(child).toMatchObject({ acquisitionType: "PASS_INCLUDED", paidAmountCny: 0, includeInCost: false });
  await expect(page.locator(`#game-addon-${child.id}`)).toContainText("季票：关联测试季票");
  await page.getByRole("button", { name: "编辑追加内容：关联测试季票", exact: true }).click();
  drawer = page.getByRole("dialog", { name: "编辑追加内容", exact: true });
  await drawer.getByRole("button", { name: /^归属版本，/ }).click(); await drawer.getByRole("option", { name: /Steam/ }).click();
  await expect(drawer).toContainText("关联内容会一起移动");
  await drawer.getByRole("button", { name: "保存修改", exact: true }).click(); await expect(drawer).toHaveCount(0);
  body = await (await page.request.get(`/api/games/${game.id}`)).json();
  expect(body.ownerships.find((item: { id: string }) => item.id === second.id).addOns).toHaveLength(2);
  expect(body.summary.totalInvested).toBe(290);
  const ended = await page.request.patch(`/api/games/${game.id}/ownerships/${second.id}/addons/${pass.id}`, { data: { accessStatus: "ENDED" } });
  expect(ended.ok()).toBeTruthy(); await page.reload();
  await expect(page.locator(`#game-addon-${child.id}`)).toContainText("季票权益已失效");
});

test("到期权益出现在详情、提醒和首页，手动失效后移除到期提醒", async ({ page }) => {
  const { game, ownership } = await setup(page.request);
  const now = new Date(); const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const response = await page.request.post(`/api/games/${game.id}/ownerships/${ownership.id}/addons`, { data: { name: "到期验证权益", acquisitionType: "SUBSCRIPTION", paidAmountCny: 0, accessStatus: "AVAILABLE", accessExpiresAt: date } });
  expect(response.ok()).toBeTruthy(); const addon = await response.json();
  await page.goto(`/games/${game.id}`); await expect(page.locator(`#game-addon-${addon.id}`)).toContainText("今日到期");
  const reminders = await (await page.request.get("/api/reminders/summary")).json();
  expect(reminders.items.filter((item: { href?: string }) => item.href?.startsWith(`/games/${game.id}`))).toHaveLength(1);
  await page.goto("/"); await expect(page.getByText(`${game.title} · 到期验证权益`, { exact: true })).toBeVisible();
  await page.goto(`/games/${game.id}`); await page.getByRole("button", { name: "编辑追加内容：到期验证权益", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "编辑追加内容", exact: true });
  await expect(drawer.getByRole("button", { name: /^权益到期日，/ })).toBeVisible();
  await drawer.getByRole("button", { name: /^使用状态，/ }).click(); await drawer.getByRole("option", { name: "已失效", exact: true }).click();
  await drawer.getByRole("button", { name: "保存修改", exact: true }).click(); await expect(drawer).toHaveCount(0);
  await expect(page.locator(`#game-addon-${addon.id}`)).toContainText("已失效");
  const final = await (await page.request.get("/api/reminders/summary")).json();
  expect(final.items.filter((item: { href?: string }) => item.href?.startsWith(`/games/${game.id}`))).toHaveLength(0);
});
