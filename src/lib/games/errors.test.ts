import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";

import { gameError, toGameErrorResponse } from "./errors";

test("Zod validation errors map to 400 with INVALID_INPUT and fieldErrors", async () => {
  const schema = z.object({ title: z.string().min(1) });
  const error = new z.ZodError(schema.safeParse({ title: "" }).error?.issues ?? []);
  const response = toGameErrorResponse(error);
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.code, "INVALID_INPUT");
  assert.ok(body.fieldErrors.title, "必须返回字段级错误");
});

test("not-found GameError maps to 404 with stable code", async () => {
  const response = toGameErrorResponse(gameError("GAME_NOT_FOUND"));
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.equal(body.code, "GAME_NOT_FOUND");
  assert.equal(typeof body.error, "string");
});

test("state and duplicate conflicts map to 409", async () => {
  for (const code of ["OWNERSHIP_STATE_CONFLICT", "GAME_DUPLICATE", "MERGE_SAME_GAME"]) {
    const response = toGameErrorResponse(gameError(code as "GAME_NOT_FOUND"));
    assert.equal(response.status, 409, `${code} 应映射为 409`);
    const body = await response.json();
    assert.equal(body.code, code);
  }
});

test("unexpected errors map to generic 500 without internal messages", async () => {
  const response = toGameErrorResponse(new Error("secret internal stack detail: disk I/O at /var/private"));
  assert.equal(response.status, 500);
  const body = await response.json();
  assert.equal(body.code, "INTERNAL_ERROR");
  assert.doesNotMatch(body.error, /disk I\/O/);
  assert.doesNotMatch(JSON.stringify(body), /var\/private/);
});

test("GameError with fieldErrors preserves them in the response", async () => {
  const response = toGameErrorResponse(
    gameError("INVALID_INPUT", "输入不合法", {
      fieldErrors: { soldAmountCny: ["金额必须大于等于 0"] }
    })
  );
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.deepEqual(body.fieldErrors, { soldAmountCny: ["金额必须大于等于 0"] });
});
