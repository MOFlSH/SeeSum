#!/usr/bin/env node

/**
 * SeeSum Node.js 运行时兼容性检查。
 *
 * 项目正式支持的 Node.js 范围与 Prisma 7 对齐：
 *   ^20.19.0 || ^22.12.0 || >=24.0.0
 *
 * 不依赖额外 npm 包，使用内置解析比较 major/minor/patch。
 * 该脚本只拒绝确实不满足 Prisma 7 运行时要求的版本；
 * 具体 ABI 问题由 scripts/check-native-dependencies.cjs 处理。
 */

const SUPPORTED_NODE_RANGES = [
  { major: 20, minimumMinor: 19 },
  { major: 22, minimumMinor: 12 },
  { major: 24, minimumMinor: 0, allowHigherMajors: true },
];

const SUPPORTED_RANGE_TEXT = "^20.19.0 || ^22.12.0 || >=24.0.0";

const MINIMUM_DETAILS = [
  "Node.js 20 系列最低要求 20.19.0",
  "Node.js 22 系列最低要求 22.12.0",
  "Node.js 24+ 系列（包含 25、26 等已验证版本）",
];

function parseVersion(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function validateNodeVersion(version) {
  const parsed = parseVersion(version);

  if (!parsed) {
    return {
      ok: false,
      major: null,
      minor: null,
      patch: null,
      message: `[SeeSum] 无法识别当前 Node.js 版本：${version}`,
    };
  }

  const { major, minor, patch } = parsed;

  const supported = SUPPORTED_NODE_RANGES.some((range) => {
    if (range.allowHigherMajors) {
      return major >= range.major;
    }
    return major === range.major && minor >= range.minimumMinor;
  });

  if (!supported) {
    return {
      ok: false,
      major,
      minor,
      patch,
      message:
        `[SeeSum] 当前使用 Node.js ${major}.${minor}.${patch}，但项目支持范围是 ${SUPPORTED_RANGE_TEXT}。\n` +
        "[SeeSum] 该范围与 Prisma 7 的运行时要求一致，最低要求如下：\n" +
        MINIMUM_DETAILS.map((line) => `[SeeSum]   - ${line}`).join("\n") +
        "\n[SeeSum] 推荐使用 Node.js 24 LTS。\n" +
        "[SeeSum] 切换 Node.js 大版本后，请重新运行 npm run setup 或 npm run repair:native，\n" +
        "[SeeSum] 让 better-sqlite3 原生模块按当前 Node.js ABI 重新编译，避免 ERR_DLOPEN_FAILED。",
    };
  }

  return { ok: true, major, minor, patch };
}

function assertSupportedNodeVersion(version = process.version) {
  const result = validateNodeVersion(version);

  if (!result.ok) {
    throw new Error(result.message);
  }

  return result;
}

if (require.main === module) {
  try {
    const result = assertSupportedNodeVersion();
    console.log(
      `[SeeSum] Node.js ${result.major}.${result.minor}.${result.patch} 在支持范围内（${SUPPORTED_RANGE_TEXT}）。`
    );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = {
  assertSupportedNodeVersion,
  validateNodeVersion,
  SUPPORTED_NODE_RANGES,
  SUPPORTED_RANGE_TEXT,
};
