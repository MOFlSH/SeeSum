const assert = require("node:assert/strict");
const test = require("node:test");

const { validateNodeVersion } = require("./check-node-version.cjs");

test("accepts Node.js 20.19.0 (minimum for 20 series)", () => {
  const result = validateNodeVersion("v20.19.0");

  assert.equal(result.ok, true);
  assert.equal(result.major, 20);
  assert.equal(result.minor, 19);
});

test("accepts higher Node.js 20 minor/patch versions", () => {
  const result = validateNodeVersion("v20.19.5");

  assert.equal(result.ok, true);
  assert.equal(result.major, 20);
  assert.equal(result.minor, 19);
});

test("accepts Node.js 22.12.0 (minimum for 22 series)", () => {
  const result = validateNodeVersion("v22.12.0");

  assert.equal(result.ok, true);
  assert.equal(result.major, 22);
  assert.equal(result.minor, 12);
});

test("accepts Node.js 24.x and 25.x", () => {
  assert.equal(validateNodeVersion("v24.0.0").ok, true);
  assert.equal(validateNodeVersion("v24.13.0").ok, true);
  assert.equal(validateNodeVersion("v25.5.0").ok, true);
});

test("accepts Node.js 26.x if present (covered by >=24 logic)", () => {
  assert.equal(validateNodeVersion("v26.0.0").ok, true);
});

test("rejects Node.js 20.18.x with Prisma 7 minimum info", () => {
  const result = validateNodeVersion("v20.18.3");

  assert.equal(result.ok, false);
  assert.equal(result.major, 20);
  assert.equal(result.minor, 18);
  assert.match(result.message, /20\.19\.0/);
  assert.match(result.message, /Prisma 7/);
  assert.match(result.message, /v20\.18\.3|20\.18\.3/);
});

test("rejects Node.js 22.11.x with Prisma 7 minimum info", () => {
  const result = validateNodeVersion("v22.11.5");

  assert.equal(result.ok, false);
  assert.equal(result.major, 22);
  assert.match(result.message, /22\.12\.0/);
  assert.match(result.message, /Prisma 7/);
});

test("rejects Node.js 18 (below supported range)", () => {
  const result = validateNodeVersion("v18.20.4");

  assert.equal(result.ok, false);
  assert.equal(result.major, 18);
  assert.match(result.message, /支持范围/);
  assert.match(result.message, /repair:native|setup/);
});

test("rejects odd versions 21 and 23 (not supported by Prisma 7)", () => {
  assert.equal(validateNodeVersion("v21.7.3").ok, false);
  assert.equal(validateNodeVersion("v23.10.0").ok, false);
});

test("rejects an invalid version string", () => {
  const result = validateNodeVersion("unknown");

  assert.equal(result.ok, false);
  assert.match(result.message, /无法识别/);
});
