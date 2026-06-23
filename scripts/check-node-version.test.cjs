const assert = require("node:assert/strict");
const test = require("node:test");

const { validateNodeVersion } = require("./check-node-version.cjs");

test("accepts Node.js 24", () => {
  assert.deepEqual(validateNodeVersion("v24.13.0"), {
    ok: true,
    major: 24,
  });
});

test("rejects Node.js 22 with an actionable message", () => {
  const result = validateNodeVersion("v22.16.0");

  assert.equal(result.ok, false);
  assert.equal(result.major, 22);
  assert.match(result.message, /Node\.js 24/);
  assert.match(result.message, /v22\.16\.0/);
  assert.match(result.message, /better-sqlite3/);
});

test("rejects an invalid version string", () => {
  const result = validateNodeVersion("unknown");

  assert.equal(result.ok, false);
  assert.match(result.message, /无法识别/);
});
