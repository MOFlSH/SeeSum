import assert from "node:assert/strict";
import test from "node:test";
import { createImportPlatformDraft } from "./game-import-state";
import { OTHER_PLATFORM_FILTER } from "@/lib/games/platforms";

test("search import without context requires an explicit platform", () => {
  const draft = createImportPlatformDraft();
  assert.equal(draft.platform, "");
  assert.equal(draft.category, "");
  assert.equal(draft.mediaFormat, "", "无上下文时不再默认 Steam / 数字版");
});

test("search import inherits a category context without inventing a platform", () => {
  const draft = createImportPlatformDraft({ initialCategory: "console" });
  assert.equal(draft.platform, "");
  assert.equal(draft.category, "console");
  assert.equal(draft.mediaFormat, "");
});

test("search import prefills a specific platform context and compatible carrier", () => {
  const ps5 = createImportPlatformDraft({ initialPlatform: "PS5" });
  assert.equal(ps5.platform, "PS5");
  assert.equal(ps5.category, "console");
  assert.equal(ps5.mediaFormat, "DISC");

  const switchDraft = createImportPlatformDraft({ initialPlatform: " Switch ", initialCategory: "pc" });
  assert.equal(switchDraft.platform, "Switch");
  assert.equal(switchDraft.category, "console", "具体平台的分类优先于列表上下文");
  assert.equal(switchDraft.mediaFormat, "CARTRIDGE");
});
test("search import never turns the collection sentinel into a platform", () => {
  const draft = createImportPlatformDraft({ initialPlatform: OTHER_PLATFORM_FILTER });
  assert.equal(draft.platform, "");
  assert.equal(draft.category, "");
  assert.equal(draft.mediaFormat, "");
});
