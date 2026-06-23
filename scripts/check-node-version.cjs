#!/usr/bin/env node

const REQUIRED_NODE_MAJOR = 24;

function validateNodeVersion(version) {
  const match = /^v?(\d+)\./.exec(version);

  if (!match) {
    return {
      ok: false,
      major: null,
      message: `[SeeSum] 无法识别当前 Node.js 版本：${version}`,
    };
  }

  const major = Number(match[1]);
  if (major !== REQUIRED_NODE_MAJOR) {
    return {
      ok: false,
      major,
      message:
        `[SeeSum] 当前使用 ${version}，但项目要求 Node.js 24.x。\n` +
        "[SeeSum] 混用 Node.js 版本会导致 better-sqlite3 原生模块 ABI 不匹配。\n" +
        "[SeeSum] 请切换到 Node.js 24 后重新运行命令。",
    };
  }

  return { ok: true, major };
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
    assertSupportedNodeVersion();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = {
  assertSupportedNodeVersion,
  validateNodeVersion,
};
