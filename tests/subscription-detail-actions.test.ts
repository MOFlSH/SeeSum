import assert from "node:assert/strict";
import test from "node:test";
import { validateCoverUrl } from "../src/components/use-subscription-detail-actions";

test("validateCoverUrl trims valid HTTP image URLs", () => {
  assert.deepEqual(validateCoverUrl("  https://example.com/logo.png  "), {
    url: "https://example.com/logo.png"
  });
});

test("validateCoverUrl rejects empty or non-http URLs", () => {
  assert.deepEqual(validateCoverUrl(""), { error: "请输入图片 URL。" });
  assert.deepEqual(validateCoverUrl("ftp://example.com/logo.png"), { error: "URL 需要以 http:// 或 https:// 开头。" });
});
