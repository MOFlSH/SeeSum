import assert from "node:assert/strict";
import test from "node:test";
import { buildManualCreatePayload, createManualGameDraft, updateManualGameDraft } from "./game-manual-create-state";
import { OTHER_PLATFORM_FILTER } from "@/lib/games/platforms";

test("catalog, ownership, and wishlist inputs survive repeated step and destination changes", () => {
  let draft = createManualGameDraft();
  draft = updateManualGameDraft(draft, {
    title: "审查临时草稿（不保存）",
    developer: "开发商",
    notes: "档案备注",
    paidAmountCny: "88",
    store: "Steam",
    desiredPlatform: "Switch",
    targetPrice: "99",
    targetCurrency: "CNY",
    wishNotes: "愿望备注"
  });
  draft = updateManualGameDraft(draft, { destination: "wishlist" });
  draft = updateManualGameDraft(draft, { destination: "ownership" });

  assert.equal(draft.title, "审查临时草稿（不保存）");
  assert.equal(draft.developer, "开发商");
  assert.equal(draft.notes, "档案备注");
  assert.equal(draft.paidAmountCny, "88");
  assert.equal(draft.targetPrice, "99");
  assert.equal(draft.wishNotes, "愿望备注");
});

test("final request payload is built from the same visible draft values", () => {
  const ownershipDraft = updateManualGameDraft(createManualGameDraft(), {
    title: "游戏 A ", developer: "Studio", notes: "note", paidAmountCny: "68", purchaseDate: "2026-09-08", store: "Steam"
  });
  const ownership = buildManualCreatePayload(ownershipDraft);
  assert.equal(ownership.catalog.title, "游戏 A");
  assert.equal(ownership.catalog.developer, "Studio");
  assert.equal(ownership.catalog.notes, "note");
  assert.equal(ownership.ownership?.paidAmountCny, 68);
  assert.equal(ownership.ownership?.purchaseDate, "2026-09-08");

  const wishDraft = updateManualGameDraft(ownershipDraft, {
    destination: "wishlist", desiredPlatform: "Switch", targetPrice: "299", targetCurrency: "CNY", wishNotes: "等促销"
  });
  const wish = buildManualCreatePayload(wishDraft);
  assert.equal(wish.destination, "wishlist");
  assert.equal(wish.wish?.desiredPlatform, "Switch");
  assert.equal(wish.wish?.targetPrice, 299);
  assert.equal(wish.wish?.notes, "等促销");
});

test("platform context preselects category, platform, and compatible carrier", () => {
  const empty = createManualGameDraft();
  assert.equal(empty.platform, "", "无平台上下文时不擅自默认 Switch 或 Steam");
  assert.equal(empty.platformCategory, "");
  assert.equal(empty.mediaFormat, "");

  const ps5 = createManualGameDraft({ platform: "PS5" });
  assert.equal(ps5.platformCategory, "console");
  assert.equal(ps5.mediaFormat, "DISC");

  const categoryOnly = createManualGameDraft({ category: "console" });
  assert.equal(categoryOnly.platform, "");
  assert.equal(categoryOnly.platformCategory, "console");
  assert.equal(categoryOnly.mediaFormat, "");

  const legacy = createManualGameDraft({ platform: "Xbox" });
  assert.equal(legacy.platformCategory, "console");
  assert.equal(legacy.mediaFormat, "DISC");
});

test("collection sentinel from the list filter never becomes a new game platform", () => {
  const draft = createManualGameDraft({ platform: OTHER_PLATFORM_FILTER });
  assert.equal(draft.platform, "");
  assert.equal(draft.desiredPlatform, "");
  assert.equal(draft.platformCategory, "");
  assert.equal(draft.mediaFormat, "");

  const payload = buildManualCreatePayload({ ...draft, title: "测试", destination: "wishlist" });
  assert.equal(payload.wish?.desiredPlatform, null);
});
