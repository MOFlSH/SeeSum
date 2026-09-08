import assert from "node:assert/strict";
import { access, mkdtemp, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  UploadError,
  assertUploadSize,
  readResponseBodyWithLimit,
  resolveAssetStorageDir,
  storeAttachment
} from "./upload";
import { saveAssetImage } from "./thumbnail";

test("asset storage paths reject traversal, separators, absolute paths, and empty ids", () => {
  const root = path.join(os.tmpdir(), "seesum-upload-root");
  for (const id of ["", "..", "../escape", "..\\escape", "C:\\escape", "/escape", ".hidden"]) {
    assert.throws(() => resolveAssetStorageDir(root, id), UploadError, id);
  }
  assert.equal(resolveAssetStorageDir(root, "asset-123"), path.join(root, "asset-123"));
});

test("local upload size is rejected before content is read", () => {
  assert.throws(() => assertUploadSize(11, 10), (error: unknown) => error instanceof UploadError && error.status === 413);
});

test("remote response without content-length is stopped when streamed bytes exceed the limit", async () => {
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(6));
      controller.enqueue(new Uint8Array(6));
      controller.close();
    }
  }));
  await assert.rejects(() => readResponseBodyWithLimit(response, 10), (error: unknown) => error instanceof UploadError && error.status === 413);
});

test("attachment database failure removes only the file created by this attempt", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "seesum-upload-"));
  const existingDir = path.join(root, "asset-123", "attachments");
  await import("node:fs/promises").then(({ mkdir, writeFile }) => mkdir(existingDir, { recursive: true }).then(() => writeFile(path.join(existingDir, "existing.txt"), "keep")));

  await assert.rejects(() => storeAttachment({
    uploadsRoot: root,
    assetId: "asset-123",
    bytes: Buffer.from("new"),
    fileName: "invoice.txt",
    fileType: "text/plain",
    createAttachment: async () => { throw new Error("database unavailable"); }
  }), /database unavailable/);

  assert.deepEqual(await readdir(existingDir), ["existing.txt"]);
});

test("invalid cover image leaves no asset directory behind", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "seesum-cover-"));
  await assert.rejects(() => saveAssetImage("asset-123", Buffer.from("not an image"), "bad.png", root));
  await assert.rejects(() => access(path.join(root, "asset-123")));
});
