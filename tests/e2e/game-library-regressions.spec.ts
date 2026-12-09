import { test, expect } from "@playwright/test";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

/**
 * 游戏库审核修复的隔离 E2E：
 * - 分页接口的载体 / 商店正向筛选；
 * - 小写、别名、自定义平台与愿望平台筛选；
 * - API 写入与 PATCH 的平台 + 载体校验；
 * - 搜索导入继承分类上下文且不默认平台。
 *
 * 运行于 data/seesum-e2e.db（playwright.config.ts 注入），
 * 所有临时数据通过唯一后缀创建并在用例结束前删除。
 */

function createDb() {
  const raw = (process.env.DATABASE_URL ?? "file:./data/seesum-e2e.db").replace(/^file:/, "");
  return new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: path.resolve(raw) })
  });
}

async function cleanup(prisma: PrismaClient, fragment: string) {
  await prisma.game.deleteMany({ where: { title: { contains: fragment } } });
}

test("API 分页筛选：载体与商店正向命中，多条件要求同一版本", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const title = `回归筛选游戏 ${suffix}`;
  const prisma = createDb();
  try {
    const created = await page.request.post("/api/games", { data: { title } });
    expect(created.ok()).toBeTruthy();
    const game = await created.json();

    const switchOwnership = await page.request.post(`/api/games/${game.id}/ownerships`, {
      data: {
        platform: "Switch",
        mediaFormat: "CARTRIDGE",
        acquisitionType: "PURCHASED",
        paidAmountCny: 200,
        store: "Nintendo eShop"
      }
    });
    expect(switchOwnership.ok()).toBeTruthy();
    const steamOwnership = await page.request.post(`/api/games/${game.id}/ownerships`, {
      data: {
        platform: "Steam",
        mediaFormat: "DIGITAL",
        acquisitionType: "PURCHASED",
        paidAmountCny: 80,
        store: "Steam"
      }
    });
    expect(steamOwnership.ok()).toBeTruthy();

    const byMedia = await page.request.get(
      `/api/games?view=library&search=${encodeURIComponent(title)}&mediaFormat=CARTRIDGE&page=1&pageSize=48`
    );
    expect(byMedia.ok()).toBeTruthy();
    const mediaBody = await byMedia.json();
    expect(mediaBody.total).toBe(1);
    expect(mediaBody.items[0].rangeSummary.currentInvested).toBe(200);

    const byStore = await page.request.get(
      `/api/games?view=library&search=${encodeURIComponent(title)}&store=${encodeURIComponent("Nintendo eShop")}&page=1&pageSize=48`
    );
    const storeBody = await byStore.json();
    expect(storeBody.total).toBe(1);
    expect(storeBody.items[0].rangeSummary.currentInvested).toBe(200);

    const conflicting = await page.request.get(
      `/api/games?view=library&search=${encodeURIComponent(title)}&mediaFormat=CARTRIDGE&store=Steam&page=1&pageSize=48`
    );
    const conflictingBody = await conflicting.json();
    expect(conflictingBody.total).toBe(0);
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("API 平台筛选：小写 / 空格、别名、自定义与其他集合", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const prisma = createDb();
  try {
    const steamGame = await prisma.game.create({ data: { title: `小写蒸汽 ${suffix}` } });
    const aliasGame = await prisma.game.create({ data: { title: `别名主机 ${suffix}` } });
    const customGame = await prisma.game.create({ data: { title: `自定义平台 ${suffix}` } });
    const wishGame = await prisma.game.create({ data: { title: `愿望蒸汽 ${suffix}` } });
    await prisma.gameOwnership.createMany({
      data: [
        {
          gameId: steamGame.id,
          platform: " steam ",
          mediaFormat: "DIGITAL",
          acquisitionType: "PURCHASED",
          paidAmountCny: 50
        },
        {
          gameId: aliasGame.id,
          platform: "Nintendo Switch",
          mediaFormat: "CARTRIDGE",
          acquisitionType: "PURCHASED",
          paidAmountCny: 120
        },
        {
          gameId: customGame.id,
          platform: "某平台",
          mediaFormat: "DIGITAL",
          acquisitionType: "PURCHASED",
          paidAmountCny: 7
        }
      ]
    });
    await prisma.gameWish.create({
      data: { gameId: wishGame.id, priority: "HIGH", desiredPlatform: " steam " }
    });

    const pc = await (
      await page.request.get(
        `/api/games?view=library&search=${encodeURIComponent(suffix)}&category=pc&page=1&pageSize=48`
      )
    ).json();
    expect(pc.items.map((item: { id: string }) => item.id)).toEqual([steamGame.id]);

    const consoleGames = await (
      await page.request.get(
        `/api/games?view=library&search=${encodeURIComponent(suffix)}&category=console&page=1&pageSize=48`
      )
    ).json();
    expect(consoleGames.items.map((item: { id: string }) => item.id)).toEqual([aliasGame.id]);

    const other = await (
      await page.request.get(
        `/api/games?view=library&search=${encodeURIComponent(suffix)}&platform=__other__&page=1&pageSize=48`
      )
    ).json();
    expect(other.items.map((item: { id: string }) => item.id)).toEqual([customGame.id]);

    const pcWishes = await (
      await page.request.get(
        `/api/games?view=wishlist&search=${encodeURIComponent(suffix)}&category=pc&page=1&pageSize=48`
      )
    ).json();
    expect(pcWishes.items.map((item: { id: string }) => item.id)).toEqual([wishGame.id]);
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("API 写入校验：非法组合被拒绝，历史组合 PATCH 保留", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const title = `回归写入校验 ${suffix}`;
  const prisma = createDb();
  try {
    const created = await page.request.post("/api/games", { data: { title } });
    const game = await created.json();

    const invalidCreate = await page.request.post(`/api/games/${game.id}/ownerships`, {
      data: {
        platform: "Steam",
        mediaFormat: "DISC",
        acquisitionType: "FREE_CLAIM"
      }
    });
    expect(invalidCreate.status()).toBe(400);
    const invalidCreateBody = await invalidCreate.json();
    expect(
      `${invalidCreateBody.error ?? ""} ${JSON.stringify(invalidCreateBody.fieldErrors ?? {})}`
    ).toContain("不兼容");

    const validCreate = await page.request.post(`/api/games/${game.id}/ownerships`, {
      data: {
        platform: "Switch",
        mediaFormat: "CARTRIDGE",
        acquisitionType: "FREE_CLAIM"
      }
    });
    expect(validCreate.ok()).toBeTruthy();
    const validOwnership = await validCreate.json();

    const invalidPatch = await page.request.patch(
      `/api/games/${game.id}/ownerships/${validOwnership.id}`,
      { data: { mediaFormat: "DISC" } }
    );
    expect(invalidPatch.status()).toBe(400);
    expect((await invalidPatch.json()).error).toContain("不兼容");

    // 历史组合通过数据库 fixture 写入，验证 PATCH 只改其他字段时可无损保存。
    const historical = await prisma.gameOwnership.create({
      data: {
        gameId: game.id,
        platform: "Steam",
        mediaFormat: "DISC",
        acquisitionType: "PURCHASED",
        paidAmountCny: 66
      }
    });
    const preserved = await page.request.patch(
      `/api/games/${game.id}/ownerships/${historical.id}`,
      { data: { editionName: "历史标准版", store: "旧商店" } }
    );
    expect(preserved.ok()).toBeTruthy();
    const preservedBody = await preserved.json();
    expect(preservedBody.platform).toBe("Steam");
    expect(preservedBody.mediaFormat).toBe("DISC");

    const invalidPlatformChange = await page.request.patch(
      `/api/games/${game.id}/ownerships/${historical.id}`,
      { data: { platform: "Switch" } }
    );
    expect(invalidPlatformChange.status()).toBe(400);

    const repaired = await page.request.patch(
      `/api/games/${game.id}/ownerships/${historical.id}`,
      { data: { platform: "Switch", mediaFormat: "CARTRIDGE" } }
    );
    expect(repaired.ok()).toBeTruthy();
    const repairedBody = await repaired.json();
    expect(repairedBody.platform).toBe("Switch");
    expect(repairedBody.mediaFormat).toBe("CARTRIDGE");
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

const mockCandidate = {
  source: "manual",
  externalId: "mock-candidate",
  title: "Mock 导入候选",
  originalTitle: null,
  releaseDate: null,
  platforms: ["Steam", "Switch"],
  genres: [],
  developers: [],
  publishers: [],
  coverUrl: null,
  heroUrl: null,
  storeUrl: null,
  description: null,
  score: 1
};

async function chooseDialogPlatform(dialog: import("@playwright/test").Locator, platformName: string) {
  const container = dialog.locator('input[name="platform"]').locator("..");
  await container.locator("button.custom-select-trigger").click();
  await dialog.getByRole("option", { name: platformName, exact: true }).click();
}

async function openMockCandidate(page: import("@playwright/test").Page) {
  await page.route("**/api/games/search**", (route) =>
    route.fulfill({ json: { candidates: [mockCandidate], errors: [] } })
  );
  await page.locator(".game-library-head-actions").getByRole("button", { name: "搜索导入" }).click();
  const dialog = page.getByRole("dialog", { name: "导入游戏" });
  await dialog.getByRole("textbox", { name: "搜索游戏名称" }).fill("mock");
  await dialog.getByRole("button", { name: /Mock 导入候选/ }).click();
  await expect(dialog.locator(".game-platform-picker")).toBeVisible();
  return dialog;
}

test("搜索导入继承主机分类但不预填具体平台", async ({ page }) => {
  await page.goto("/games?category=console");
  const dialog = await openMockCandidate(page);

  await expect(dialog.locator(".game-platform-pills .segmented-btn.active")).toHaveText("主机游戏");
  const platformTrigger = dialog.locator('input[name="platform"]').locator("..").locator("button.custom-select-trigger");
  await expect(platformTrigger).toContainText("请选择平台");
  await expect(dialog.locator('input[name="mediaFormat"]').locator("..").locator("button.custom-select-trigger")).toBeDisabled();
});

test("无分类上下文时搜索导入不默认 Steam", async ({ page }) => {
  await page.goto("/games");
  const dialog = await openMockCandidate(page);

  await expect(dialog.locator(".game-platform-pills .segmented-btn.active")).toHaveCount(0);
  const platformTrigger = dialog.locator('input[name="platform"]').locator("..").locator("button.custom-select-trigger");
  await expect(platformTrigger).toContainText("请选择平台");
  await expect(platformTrigger).not.toContainText("Steam");
});
test("API 拒绝将内部集合标识写入持有版本或愿望", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const title = `内部标识写入 ${suffix}`;
  const prisma = createDb();
  try {
    const created = await page.request.post("/api/games", { data: { title } });
    const game = await created.json();

    const invalidOwnership = await page.request.post(`/api/games/${game.id}/ownerships`, {
      data: {
        platform: "__other__",
        mediaFormat: "DIGITAL",
        acquisitionType: "FREE_CLAIM"
      }
    });
    expect(invalidOwnership.status()).toBe(400);

    const invalidWish = await page.request.put(`/api/games/${game.id}/wish`, {
      data: { desiredPlatform: " __other__ ", priority: "MEDIUM" }
    });
    expect(invalidWish.status()).toBe(400);

    const invalidAcquire = await page.request.post(`/api/games/${game.id}/wish/acquire`, {
      data: {
        platform: "__other__",
        mediaFormat: "DIGITAL",
        acquisitionType: "FREE_CLAIM"
      }
    });
    expect(invalidAcquire.status()).toBe(400);

    const invalidImport = await page.request.post("/api/games/import-candidate", {
      data: {
        destination: "ownership",
        candidateSnapshot: {
          source: "manual",
          externalId: `sentinel-${suffix}`,
          title: `内部标识导入 ${suffix}`
        },
        ownershipInput: {
          platform: "__other__",
          mediaFormat: "DIGITAL",
          acquisitionType: "FREE_CLAIM"
        }
      }
    });
    expect(invalidImport.status()).toBe(400);

    const detail = await (await page.request.get(`/api/games/${game.id}`)).json();
    expect(detail.ownerships).toHaveLength(0);
    expect(detail.wish).toBeNull();

    const valid = await page.request.post(`/api/games/${game.id}/ownerships`, {
      data: {
        platform: "Switch",
        mediaFormat: "CARTRIDGE",
        acquisitionType: "FREE_CLAIM"
      }
    });
    expect(valid.ok()).toBeTruthy();
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("API 预筛选覆盖 PS  4 的内部连续空白且不误命中自定义平台", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const prisma = createDb();
  try {
    const psGame = await prisma.game.create({ data: { title: `PS 双空格 ${suffix}` } });
    const pspGame = await prisma.game.create({ data: { title: `PSP 自定义 ${suffix}` } });
    const psWish = await prisma.game.create({ data: { title: `PS 双空格愿望 ${suffix}` } });
    await prisma.gameOwnership.createMany({
      data: [
        {
          gameId: psGame.id,
          platform: "PS  4",
          mediaFormat: "DISC",
          acquisitionType: "PURCHASED",
          paidAmountCny: 120
        },
        {
          gameId: pspGame.id,
          platform: "PSP 模拟器",
          mediaFormat: "DIGITAL",
          acquisitionType: "PURCHASED",
          paidAmountCny: 9
        }
      ]
    });
    await prisma.gameWish.create({
      data: { gameId: psWish.id, priority: "HIGH", desiredPlatform: "PS  4" }
    });

    const consoleResult = await (
      await page.request.get(
        `/api/games?view=library&search=${encodeURIComponent(suffix)}&category=console&page=1&pageSize=48`
      )
    ).json();
    expect(consoleResult.items.map((item: { id: string }) => item.id)).toEqual([psGame.id]);
    expect(consoleResult.summary.currentInvested).toBe(120);

    const platformResult = await (
      await page.request.get(
        `/api/games?view=library&search=${encodeURIComponent(suffix)}&platform=PS4&page=1&pageSize=48`
      )
    ).json();
    expect(platformResult.items.map((item: { id: string }) => item.id)).toEqual([psGame.id]);

    const consoleWishResult = await (
      await page.request.get(
        `/api/games?view=wishlist&search=${encodeURIComponent(suffix)}&category=console&page=1&pageSize=48`
      )
    ).json();
    expect(consoleWishResult.items.map((item: { id: string }) => item.id)).toEqual([psWish.id]);

    const others = await (
      await page.request.get(
        `/api/games?view=library&search=${encodeURIComponent(suffix)}&platform=__other__&page=1&pageSize=48`
      )
    ).json();
    expect(others.items.map((item: { id: string }) => item.id)).toEqual([pspGame.id]);
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("其他集合筛选下新增游戏、愿望和搜索导入都不会继承内部标识", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const ownedTitle = `其他筛选新增 ${suffix}`;
  const wishTitle = `其他筛选愿望 ${suffix}`;
  const prisma = createDb();
  try {
    // 新增持有游戏：平台为空，未选择时阻止提交。
    await page.goto("/games?platform=__other__");
    await page.locator(".game-library-head-actions").getByRole("button", { name: "新增游戏" }).click();
    const ownedDialog = page.getByRole("dialog", { name: "新增游戏" });
    await ownedDialog.locator('input[name="title"]').fill(ownedTitle);
    await ownedDialog.getByRole("button", { name: "下一步" }).click();
    await expect(ownedDialog.locator(".game-platform-picker")).toBeVisible();
    const ownedPlatform = ownedDialog.locator('input[name="platform"]').locator("..").locator("button.custom-select-trigger");
    await expect(ownedPlatform).toContainText("请选择平台");
    await ownedDialog.locator('input[name="paidAmountCny"]').fill("12");
    await ownedDialog.getByRole("button", { name: "完成创建" }).click();
    await expect(ownedDialog.getByText("请选择具体平台。")).toBeVisible();
    await expect(ownedDialog).toBeVisible();

    await chooseDialogPlatform(ownedDialog, "Nintendo Switch");
    await ownedDialog.getByRole("button", { name: "完成创建" }).click();
    await expect(ownedDialog).toHaveCount(0);
    const ownedDetail = await (
      await page.request.get(`/api/games?view=library&search=${encodeURIComponent(ownedTitle)}&page=1&pageSize=48`)
    ).json();
    expect(ownedDetail.items[0].ownerships[0].platform).toBe("Switch");

    // 愿望单入口：同样不能带上 __other__。
    await page.goto("/games?view=wishlist&wishPlatform=__other__");
    await page.locator(".game-library-head-actions").getByRole("button", { name: "新增游戏" }).click();
    const wishDialog = page.getByRole("dialog", { name: "新增游戏" });
    await wishDialog.locator('input[name="title"]').fill(wishTitle);
    await wishDialog.getByRole("button", { name: "下一步" }).click();
    await wishDialog.getByRole("button", { name: "加入愿望单" }).click();
    await expect(wishDialog.locator(".game-platform-picker")).toBeVisible();
    const wishPlatform = wishDialog.locator('input[name="platform"]').locator("..").locator("button.custom-select-trigger");
    // 愿望平台允许不指定，但绝不能继承内部集合标识。
    await expect(wishPlatform).toContainText("不指定平台");
    await chooseDialogPlatform(wishDialog, "Nintendo Switch");
    await wishDialog.getByRole("button", { name: "完成创建" }).click();
    await expect(wishDialog).toHaveCount(0);
    const wishDetail = await (
      await page.request.get(`/api/games?view=wishlist&search=${encodeURIComponent(wishTitle)}&page=1&pageSize=48`)
    ).json();
    expect(wishDetail.items[0].wish.desiredPlatform).toBe("Switch");

    // 搜索导入入口：其他集合筛选不预填平台。
    await page.goto("/games?platform=__other__");
    const importDialog = await openMockCandidate(page);
    const importPlatform = importDialog.locator('input[name="platform"]').locator("..").locator("button.custom-select-trigger");
    await expect(importPlatform).toContainText("请选择平台");
    await expect(importDialog.locator(".game-platform-pills .segmented-btn.active")).toHaveCount(0);
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("历史平台在编辑表单正确回显，只改其他字段保持原始值", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const prisma = createDb();
  const cases = [
    { platform: " steam ", mediaFormat: "DIGITAL" as const, expected: "Steam（当前记录）" },
    { platform: "Nintendo Switch", mediaFormat: "CARTRIDGE" as const, expected: "Nintendo Switch（当前记录）" },
    { platform: " 某平台 ", mediaFormat: "DIGITAL" as const, expected: "某平台（自定义）" },
    { platform: "PS  4", mediaFormat: "DISC" as const, expected: "PlayStation 4（当前记录）" }
  ];
  try {
    const seeded: Array<{ gameId: string; ownershipId: string; platform: string }> = [];
    for (const [index, item] of cases.entries()) {
      const game = await prisma.game.create({ data: { title: `历史回显 ${suffix} ${index}` } });
      const ownership = await prisma.gameOwnership.create({
        data: {
          gameId: game.id,
          platform: item.platform,
          mediaFormat: item.mediaFormat,
          acquisitionType: "PURCHASED",
          paidAmountCny: 20 + index
        }
      });
      seeded.push({ gameId: game.id, ownershipId: ownership.id, platform: item.platform });
    }

    for (const [index, item] of cases.entries()) {
      const entry = seeded[index];
      await page.goto(`/games/${entry.gameId}`);
      await page.locator(".game-ownership-card").getByRole("button", { name: /^编辑/ }).click();
      const dialog = page.getByRole("dialog", { name: "编辑持有版本" });
      await expect(dialog).toBeVisible();
      const platformTrigger = dialog.locator('input[name="platform"]').locator("..").locator("button.custom-select-trigger");
      await expect(platformTrigger).toContainText(item.expected);
      await dialog.locator('input[name="editionName"]').fill(`历史编辑 ${index}`);
      await dialog.getByRole("button", { name: "保存修改" }).click();
      await expect(dialog).toHaveCount(0);

      const detail = await (await page.request.get(`/api/games/${entry.gameId}`)).json();
      expect(detail.ownerships[0].platform).toBe(item.platform);
      expect(detail.ownerships[0].editionName).toBe(`历史编辑 ${index}`);
    }

    // 主动切换平台时新选择正常生效。
    const switchEntry = seeded[0];
    await page.goto(`/games/${switchEntry.gameId}`);
    await page.locator(".game-ownership-card").getByRole("button", { name: /^编辑/ }).click();
    const switchDialog = page.getByRole("dialog", { name: "编辑持有版本" });
    await switchDialog.locator(".game-platform-pills").getByRole("button", { name: "主机游戏" }).click();
    await chooseDialogPlatform(switchDialog, "Nintendo Switch 2");
    await switchDialog.getByRole("button", { name: "保存修改" }).click();
    await expect(switchDialog).toHaveCount(0);
    const switched = await (await page.request.get(`/api/games/${switchEntry.gameId}`)).json();
    expect(switched.ownerships[0].platform).toBe("Switch 2");
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("API 搜索导入愿望单拒绝内部保留标识且无残留", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const prisma = createDb();
  try {
    for (const [label, desiredPlatform] of [
      ["无空格", "__other__"],
      ["首尾空格", " __other__ "]
    ] as const) {
      const title = `导入保留愿望 ${label} ${suffix}`;
      const response = await page.request.post("/api/games/import-candidate", {
        data: {
          destination: "wishlist",
          candidateSnapshot: {
            source: "manual",
            externalId: `wish-reserved-${label}-${suffix}`,
            title
          },
          wishInput: { desiredPlatform, priority: "HIGH" }
        }
      });
      expect(response.status()).toBe(400);
      const body = await response.json();
      expect(
        `${body.error ?? ""} ${JSON.stringify(body.fieldErrors ?? {})}`
      ).toContain("内部筛选标识");
      expect(await prisma.game.findFirst({ where: { title } })).toBeNull();
      expect(
        await prisma.gameExternalLink.findFirst({
          where: { externalId: `wish-reserved-${label}-${suffix}` }
        })
      ).toBeNull();
    }

    const custom = await page.request.post("/api/games/import-candidate", {
      data: {
        destination: "wishlist",
        candidateSnapshot: {
          source: "manual",
          externalId: `wish-custom-${suffix}`,
          title: `导入自定义愿望 ${suffix}`
        },
        wishInput: { desiredPlatform: "某平台", priority: "HIGH" }
      }
    });
    expect(custom.status()).toBe(201);
    expect((await custom.json()).wish.desiredPlatform).toBe("某平台");

    const unspecified = await page.request.post("/api/games/import-candidate", {
      data: {
        destination: "wishlist",
        candidateSnapshot: {
          source: "manual",
          externalId: `wish-unspecified-${suffix}`,
          title: `导入未指定愿望 ${suffix}`
        }
      }
    });
    expect(unspecified.status()).toBe(201);
    const unspecifiedWish = (await unspecified.json()).wish;
    expect(unspecifiedWish.desiredPlatform).toBeNull();
    expect(unspecifiedWish.priority).toBe("MEDIUM");
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("API 搜索导入更新愿望时拒绝保留标识并保留未提供字段", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const title = `导入更新愿望 ${suffix}`;
  const prisma = createDb();
  try {
    const game = await prisma.game.create({ data: { title } });
    await prisma.gameExternalLink.create({
      data: { gameId: game.id, source: "steam", externalId: `wish-update-${suffix}` }
    });
    await prisma.gameWish.create({
      data: {
        gameId: game.id,
        desiredPlatform: "Switch",
        priority: "HIGH",
        targetPrice: 200,
        targetCurrency: "CNY",
        notes: "原备注"
      }
    });

    const reserved = await page.request.post("/api/games/import-candidate", {
      data: {
        destination: "wishlist",
        candidateSnapshot: {
          source: "steam",
          externalId: `wish-update-${suffix}`,
          title
        },
        wishInput: { desiredPlatform: " __other__ ", priority: "LOW" }
      }
    });
    expect(reserved.status()).toBe(400);

    const unchanged = await (await page.request.get(`/api/games/${game.id}`)).json();
    expect(unchanged.wish.desiredPlatform).toBe("Switch");
    expect(unchanged.wish.priority).toBe("HIGH");
    expect(unchanged.wish.targetPrice).toBe(200);
    expect(unchanged.wish.targetCurrency).toBe("CNY");
    expect(unchanged.wish.notes).toBe("原备注");

    const partial = await page.request.post("/api/games/import-candidate", {
      data: {
        destination: "wishlist",
        candidateSnapshot: {
          source: "steam",
          externalId: `wish-update-${suffix}`,
          title
        },
        wishInput: { priority: "LOW" }
      }
    });
    expect(partial.status()).toBe(201);
    const partialWish = (await partial.json()).wish;
    expect(partialWish.priority).toBe("LOW");
    expect(partialWish.desiredPlatform).toBe("Switch");
    expect(partialWish.targetPrice).toBe(200);
    expect(partialWish.targetCurrency).toBe("CNY");
    expect(partialWish.notes).toBe("原备注");
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("API 搜索导入愿望支持价格/币种单边更新并拒绝单边清空", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const title = `导入价格币种 ${suffix}`;
  const externalId = `wish-price-${suffix}`;
  const prisma = createDb();
  try {
    const game = await prisma.game.create({ data: { title } });
    await prisma.gameExternalLink.create({
      data: { gameId: game.id, source: "steam", externalId }
    });
    const resetWish = () =>
      prisma.gameWish.upsert({
        where: { gameId: game.id },
        create: {
          gameId: game.id,
          desiredPlatform: "PS5",
          priority: "HIGH",
          targetPrice: 200,
          targetCurrency: "CNY",
          notes: "基准备注"
        },
        update: {
          desiredPlatform: "PS5",
          priority: "HIGH",
          targetPrice: 200,
          targetCurrency: "CNY",
          notes: "基准备注"
        }
      });
    await resetWish();

    const importWish = (wishInput: Record<string, unknown>) =>
      page.request.post("/api/games/import-candidate", {
        data: {
          destination: "wishlist",
          candidateSnapshot: { source: "steam", externalId, title },
          wishInput
        }
      });

    const priceOnly = await importWish({ targetPrice: 150 });
    expect(priceOnly.status()).toBe(201);
    const priceWish = (await priceOnly.json()).wish;
    expect(priceWish.targetPrice).toBe(150);
    expect(priceWish.targetCurrency).toBe("CNY");
    expect(priceWish.priority).toBe("HIGH");
    expect(priceWish.notes).toBe("基准备注");

    await resetWish();
    const currencyOnly = await importWish({ targetCurrency: "USD" });
    expect(currencyOnly.status()).toBe(201);
    const currencyWish = (await currencyOnly.json()).wish;
    expect(currencyWish.targetPrice).toBe(200);
    expect(currencyWish.targetCurrency).toBe("USD");

    await resetWish();
    for (const invalidInput of [{ targetPrice: null }, { targetCurrency: null }]) {
      const invalid = await page.request.post("/api/games/import-candidate", {
        data: {
          destination: "wishlist",
          candidateSnapshot: { source: "steam", externalId, title: `不应改写的标题 ${suffix}` },
          wishInput: invalidInput
        }
      });
      expect(invalid.status()).toBe(400);
      expect((await invalid.json()).error).toContain("同时填写或同时清空");
      const wish = await prisma.gameWish.findUniqueOrThrow({ where: { gameId: game.id } });
      expect(wish.targetPrice).toBe(200);
      expect(wish.targetCurrency).toBe("CNY");
      expect(wish.priority).toBe("HIGH");
      expect(wish.notes).toBe("基准备注");
      expect(wish.desiredPlatform).toBe("PS5");
      const gameRow = await prisma.game.findUniqueOrThrow({ where: { id: game.id } });
      expect(gameRow.title).toBe(title);
      expect(await prisma.gameExternalLink.count({ where: { gameId: game.id } })).toBe(1);
    }

    const bothCleared = await importWish({ targetPrice: null, targetCurrency: null });
    expect(bothCleared.status()).toBe(201);
    const clearedWish = (await bothCleared.json()).wish;
    expect(clearedWish.targetPrice).toBeNull();
    expect(clearedWish.targetCurrency).toBeNull();

    await resetWish();
    const partialFields = await importWish({ priority: "LOW", notes: "只改这两个" });
    expect(partialFields.status()).toBe(201);
    const partialWish = (await partialFields.json()).wish;
    expect(partialWish.priority).toBe("LOW");
    expect(partialWish.notes).toBe("只改这两个");
    expect(partialWish.targetPrice).toBe(200);
    expect(partialWish.targetCurrency).toBe("CNY");
    expect(partialWish.desiredPlatform).toBe("PS5");
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});

test("API 新建导入愿望仅提供价格或币种时 400 且无残留", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const prisma = createDb();
  try {
    for (const [label, wishInput] of [
      ["仅价格", { targetPrice: 150 }],
      ["仅币种", { targetCurrency: "USD" }]
    ] as const) {
      const title = `新建导入愿望 ${label} ${suffix}`;
      const response = await page.request.post("/api/games/import-candidate", {
        data: {
          destination: "wishlist",
          candidateSnapshot: {
            source: "manual",
            externalId: `wish-new-${label}-${suffix}`,
            title
          },
          wishInput
        }
      });
      expect(response.status()).toBe(400);
      expect((await response.json()).error).toContain("同时填写或同时清空");
      expect(await prisma.game.findFirst({ where: { title } })).toBeNull();
      expect(
        await prisma.gameExternalLink.findFirst({
          where: { externalId: `wish-new-${label}-${suffix}` }
        })
      ).toBeNull();
    }
  } finally {
    await cleanup(prisma, suffix);
    await prisma.$disconnect();
  }
});
