import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  parseTrashQuery,
  removeAssetUploadDir,
  resolveAssetUploadDir
} from "../src/lib/trash";
import { trashEmptyState, trashToolbarState } from "../src/lib/trash-ui";

test("parseTrashQuery builds OR search over name/code/serial and deletedAt sort desc by default", () => {
  const parsed = parseTrashQuery(new URLSearchParams("search=ipad&categoryId=phone"));

  assert.equal(parsed.sort, "deleted_desc");
  assert.deepEqual(parsed.where, {
    deletedAt: { not: null },
    categoryId: "phone",
    OR: [
      { name: { contains: "ipad" } },
      { assetCode: { contains: "ipad" } },
      { serialNumber: { contains: "ipad" } }
    ]
  });
  assert.deepEqual(parsed.orderBy, { deletedAt: "desc" });
});

test("parseTrashQuery accepts ascending deletedAt sort", () => {
  const parsed = parseTrashQuery(new URLSearchParams("sort=deleted_asc"));
  assert.deepEqual(parsed.orderBy, { deletedAt: "asc" });
});

test("resolveAssetUploadDir stays inside uploads/assets", () => {
  const result = resolveAssetUploadDir("asset-123");
  assert.ok(result);
  assert.equal(result, path.resolve(process.cwd(), "uploads", "assets", "asset-123"));
});

test("resolveAssetUploadDir rejects traversal-like ids", () => {
  assert.equal(resolveAssetUploadDir("../escape"), null);
});

test("removeAssetUploadDir deletes nested asset upload directories", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "seesum-trash-"));
  const assetDir = path.join(tmp, "uploads", "assets", "asset-123", "attachments");
  await mkdir(assetDir, { recursive: true });
  await writeFile(path.join(assetDir, "invoice.txt"), "ok");

  await removeAssetUploadDir("asset-123", path.join(tmp, "uploads", "assets"));

  await assert.rejects(() => access(path.join(tmp, "uploads", "assets", "asset-123")));
});

test("trash toolbar state disables batch restore when nothing is selected", () => {
  assert.deepEqual(trashToolbarState([], false), {
    selectedCount: 0,
    canRestoreSelected: false,
    canClearAll: false
  });
});

test("trash empty state copy matches confirmed product wording", () => {
  assert.deepEqual(trashEmptyState(), {
    title: "回收站是空的",
    description: "删除的资产会暂存在这里，你可以在需要时恢复它们。"
  });
});
