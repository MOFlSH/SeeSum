#!/usr/bin/env node

/**
 * 跨平台 npm 子进程运行辅助。
 *
 * Windows 上直接 spawnSync('npm.cmd', args, { shell: false }) 会报 EINVAL，
 * 因此在 Windows 回退到 cmd.exe /c 形式；如果环境已注入 npm_execpath
 * （npm run 场景），则优先用 node 直接执行 npm-cli.js，避免 shell 差异。
 */

const { spawnSync } = require("node:child_process");

function npmExecutable() {
  if (process.platform === "win32") {
    // cmd.exe /c 需要完整命令作为单个字符串；npm.cmd 会把剩余参数原样透传
    return { command: "cmd.exe", prefix: ["/d", "/s", "/c"], script: "npm.cmd" };
  }
  return { command: "npm", prefix: [], script: "npm" };
}

/**
 * 运行 npm 命令。
 * @param {string[]} args npm 参数，如 ["install", "--no-audit"]
 * @param {{cwd?: string, stdio?: "inherit"|"pipe"|"ignore"}} options
 * @returns {{ok: boolean, status: number|null, error: Error|null}}
 */
function runNpm(args, { cwd = process.cwd(), stdio = "inherit" } = {}) {
  const npmExecPath = process.env.npm_execpath;

  let result;
  if (npmExecPath) {
    result = spawnSync(process.execPath, [npmExecPath, ...args], {
      cwd,
      stdio,
      shell: false,
      windowsHide: true,
    });
  } else {
    const { command, prefix, script } = npmExecutable();
    const fullArgs = [...prefix, `${script} ${args.join(" ")}`];
    result = spawnSync(command, fullArgs, {
      cwd,
      stdio,
      shell: false,
      windowsHide: true,
    });
  }

  return {
    ok: !result.error && result.status === 0,
    status: result.status,
    error: result.error || null,
  };
}

module.exports = { runNpm };
