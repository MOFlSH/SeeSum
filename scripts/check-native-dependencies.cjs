#!/usr/bin/env node

/**
 * SeeSum better-sqlite3 原生模块健康检查与可恢复修复。
 *
 * 用法:
 *   node scripts/check-native-dependencies.cjs             # check:native，只检查
 *   node scripts/check-native-dependencies.cjs --repair    # repair:native，先检查再修复
 *
 * 设计原则:
 *   - 只验证项目真正使用的 better-sqlite3：加载模块、打开内存数据库、执行查询、关闭。
 *   - 检测与修复分离：check 只输出原因；repair 使用当前 Node.js 重新编译/安装依赖。
 *   - 不静默删除整个 node_modules；破坏性清理只作为最后指引中的用户主动命令。
 */

const fs = require("node:fs");
const path = require("node:path");
const { runNpm } = require("./npm-run.cjs");

const MODULE_NAME = "better-sqlite3";
const ROOT = path.resolve(__dirname, "..");

/**
 * 检查 better-sqlite3 原生模块是否健康。
 * 通过参数注入 require/existsSync，便于单元测试，无需破坏真实 node_modules。
 *
 * @returns {{ok: boolean, status: "ok"|"not-installed"|"abi-mismatch"|"load-error", message: string, errorCode: string|null}}
 */
function checkNativeDependencies({
  root = ROOT,
  requireFn = require,
  existsFn = fs.existsSync,
} = {}) {
  const moduleDir = path.join(root, "node_modules", MODULE_NAME);

  if (!existsFn(moduleDir)) {
    return {
      ok: false,
      status: "not-installed",
      errorCode: "MODULE_NOT_INSTALLED",
      message:
        `[SeeSum] ${MODULE_NAME} 尚未安装（缺少 node_modules/${MODULE_NAME}）。\n` +
        "[SeeSum] 请运行 npm run setup（或先 npm install）完成依赖安装。",
    };
  }

  let Database;
  try {
    Database = requireFn(MODULE_NAME);
  } catch (error) {
    const code = error && error.code ? String(error.code) : "";
    const messageText = error && error.message ? String(error.message) : String(error);

    if (code === "MODULE_NOT_FOUND" || /Cannot find module/i.test(messageText)) {
      return {
        ok: false,
        status: "not-installed",
        errorCode: code || "MODULE_NOT_FOUND",
        message:
          `[SeeSum] ${MODULE_NAME} 无法加载（模块文件缺失）：${messageText.split("\n")[0]}\n` +
          "[SeeSum] 请运行 npm run repair:native 重新安装依赖。",
      };
    }

    if (
      code === "ERR_DLOPEN_FAILED" ||
      /NODE_MODULE_VERSION/i.test(messageText) ||
      /compiled against a different Node\.js version/i.test(messageText)
    ) {
      return {
        ok: false,
        status: "abi-mismatch",
        errorCode: code || "ERR_DLOPEN_FAILED",
        message:
          `[SeeSum] ${MODULE_NAME} 原生模块与当前 Node.js ${process.version} 的 ABI 不匹配。\n` +
          `[SeeSum] 原因：当前 node_modules 中的 ${MODULE_NAME} 是按其他 Node.js 版本编译的，\n` +
          "[SeeSum] 无法在当前运行时加载（ERR_DLOPEN_FAILED / NODE_MODULE_VERSION）。\n" +
          "[SeeSum] 请运行 npm run repair:native 使用当前 Node.js 重新编译，\n" +
          "[SeeSum] 或运行 npm run setup 重新安装依赖。\n" +
          `[SeeSum] 技术细节：${messageText.split("\n")[0]}`,
      };
    }

    return {
      ok: false,
      status: "load-error",
      errorCode: code || "LOAD_ERROR",
      message:
        `[SeeSum] ${MODULE_NAME} 加载失败：${messageText.split("\n")[0]}\n` +
        "[SeeSum] 请查看上方错误信息；必要时可删除 node_modules 后重新运行 npm run setup。",
    };
  }

  try {
    const db = new Database(":memory:");
    const row = db.prepare("SELECT 1 AS ok").get();
    db.close();
    if (row && row.ok === 1) {
      return {
        ok: true,
        status: "ok",
        errorCode: null,
        message: `[SeeSum] ${MODULE_NAME} 原生模块健康（Node.js ${process.version} ABI 匹配）。`,
      };
    }
  } catch (error) {
    const code = error && error.code ? String(error.code) : "";
    const messageText = error && error.message ? String(error.message) : String(error);

    if (
      code === "ERR_DLOPEN_FAILED" ||
      /NODE_MODULE_VERSION/i.test(messageText) ||
      /compiled against a different Node\.js version/i.test(messageText)
    ) {
      return {
        ok: false,
        status: "abi-mismatch",
        errorCode: code || "ERR_DLOPEN_FAILED",
        message:
          `[SeeSum] ${MODULE_NAME} 原生模块与当前 Node.js ${process.version} 的 ABI 不匹配。\n` +
          `[SeeSum] 原因：当前 node_modules 中的 ${MODULE_NAME} 是按其他 Node.js 版本编译的，\n` +
          "[SeeSum] 无法在当前运行时加载（ERR_DLOPEN_FAILED / NODE_MODULE_VERSION）。\n" +
          "[SeeSum] 请运行 npm run repair:native 使用当前 Node.js 重新编译，\n" +
          "[SeeSum] 或运行 npm run setup 重新安装依赖。\n" +
          `[SeeSum] 技术细节：${messageText.split("\n")[0]}`,
      };
    }

    return {
      ok: false,
      status: "load-error",
      errorCode: code || "QUERY_FAILED",
      message:
        `[SeeSum] ${MODULE_NAME} 内存数据库查询验证失败：${messageText.split("\n")[0]}\n` +
        "[SeeSum] 请运行 npm run repair:native 修复。",
    };
  }

  return {
    ok: false,
    status: "load-error",
    errorCode: "QUERY_FAILED",
    message: `[SeeSum] ${MODULE_NAME} 查询验证返回异常结果。`,
  };
}

/**
 * 运行一个 npm 子进程，沿用当前环境与项目根目录。
 * @returns {boolean} 是否成功
 */
function runNpmFnImpl(args, { root = ROOT, label = "npm" } = {}) {
  const result = runNpm(args, { cwd: root });

  if (result.error) {
    console.error(`[SeeSum] ${label} 启动失败：${result.error.message}`);
    return false;
  }

  if (!result.ok) {
    console.error(`[SeeSum] ${label} 退出码 ${result.status}`);
    return false;
  }

  return true;
}

/**
 * 修复 better-sqlite3 原生模块。
 * 1. 先检查当前状态；健康则直接返回。
 * 2. 未安装 → 基于 lockfile 完整安装（优先 npm ci，失败退回 npm install）。
 * 3. ABI 不匹配 / 加载失败 → npm rebuild better-sqlite3；失败再退回完整安装。
 * 4. 修复后重新检查，返回最终状态。
 *
 * @returns {{ok: boolean, status: "already-ok"|"repaired"|"failed", message: string}}
 */
function repairNativeDependencies({
  root = ROOT,
  requireFn = require,
  existsFn = fs.existsSync,
  runNpmFn = runNpmFnImpl,
} = {}) {
  const before = checkNativeDependencies({ root, requireFn, existsFn });

  if (before.ok) {
    return { ok: true, status: "already-ok", message: before.message };
  }

  if (before.status === "not-installed") {
    console.log("[SeeSum] 检测到原生模块未安装，开始安装依赖...");
    const installed =
      runNpmFn(["ci", "--no-audit", "--no-fund"], { root }) ||
      runNpmFn(["install", "--no-audit", "--no-fund"], { root });
    if (!installed) {
      return {
        ok: false,
        status: "failed",
        message:
          "[SeeSum] 依赖安装失败。请检查网络或 npm 配置后重试 npm run repair:native。",
      };
    }
  } else {
    console.log("[SeeSum] 使用当前 Node.js 重新编译 better-sqlite3...");
    const rebuilt = runNpmFn(["rebuild", MODULE_NAME], { root });
    if (!rebuilt) {
      console.log("[SeeSum] rebuild 失败，尝试基于 lockfile 完整重装依赖...");
      const installed =
        runNpmFn(["ci", "--no-audit", "--no-fund"], { root }) ||
        runNpmFn(["install", "--no-audit", "--no-fund"], { root });
      if (!installed) {
        return {
          ok: false,
          status: "failed",
          message:
            "[SeeSum] 依赖重新安装失败。请检查网络后重试 npm run repair:native。\n" +
            "[SeeSum] 如果问题持续，请在项目根目录手动执行：\n" +
            `[SeeSum]   删除 node_modules（此操作不会影响 data/ 与 uploads/），然后运行 npm run setup。`,
        };
      }
    }
  }

  const after = checkNativeDependencies({ root, requireFn, existsFn });
  if (after.ok) {
    return { ok: true, status: "repaired", message: after.message };
  }

  return {
    ok: false,
    status: "failed",
    message:
      after.message +
      "\n[SeeSum] 如果问题持续，请在项目根目录手动执行：\n" +
      `[SeeSum]   删除 node_modules（此操作不会影响 data/ 与 uploads/），然后运行 npm run setup。`,
  };
}

if (require.main === module) {
  const repair = process.argv.includes("--repair");

  if (repair) {
    const result = repairNativeDependencies();
    console.log(result.message);
    process.exit(result.ok ? 0 : 1);
  }

  const result = checkNativeDependencies();
  console.log(result.message);
  process.exit(result.ok ? 0 : 1);
}

module.exports = {
  checkNativeDependencies,
  repairNativeDependencies,
  MODULE_NAME,
};
