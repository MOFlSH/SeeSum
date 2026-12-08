#!/usr/bin/env node

const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { assertSupportedNodeVersion } = require("./check-node-version.cjs");
const { checkNativeDependencies, repairNativeDependencies } = require("./check-native-dependencies.cjs");

assertSupportedNodeVersion();

const root = path.resolve(__dirname, "..");
const host = "127.0.0.1";
const port = 9668;
const url = `http://${host}:${port}`;

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const dbFile = path.join(root, "data", "seesum.db");

function log(message) {
  console.log(`[SeeSum] ${message}`);
}

function run(command, args, label) {
  log(label);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: false,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited with code ${result.status}`);
  }
}

function isPortOpen() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.setTimeout(800, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function waitForHttp(timeoutMs = 90000) {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const tick = () => {
      const request = http.get(url, (response) => {
        response.resume();
        resolve();
      });

      request.once("error", () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }

        setTimeout(tick, 1000);
      });

      request.setTimeout(3000, () => {
        request.destroy();
      });
    };

    tick();
  });
}

function openBrowser() {
  const candidates =
    process.platform === "win32"
      ? [["cmd", ["/c", "start", "", url]]]
      : process.platform === "darwin"
        ? [["open", [url]]]
        : [
            ["xdg-open", [url]],
            ["wslview", [url]],
            ["powershell.exe", ["-NoProfile", "-Command", `Start-Process '${url}'`]],
          ];

  for (const [command, args] of candidates) {
    const result = spawnSync(command, args, {
      cwd: root,
      stdio: "ignore",
      shell: false,
      windowsHide: true,
    });

    if (!result.error && result.status === 0) {
      log(`Opened ${url}`);
      return;
    }
  }

  log(`Browser auto-open failed. Please open ${url}`);
}

function ensureNativeDependencies() {
  const check = checkNativeDependencies({ root });

  if (check.ok) {
    return;
  }

  log(check.message);
  log("Detected native module issue; running repair:native with the current Node.js...");
  const repair = repairNativeDependencies({ root });

  if (!repair.ok) {
    throw new Error(repair.message);
  }

  log(repair.message);
}

async function main() {
  log(`Project: ${root}`);

  if (!fs.existsSync(nextBin)) {
    run(npmCmd, ["install"], "Dependencies are missing; running npm install...");
  }

  ensureNativeDependencies();

  if (!fs.existsSync(dbFile)) {
    run(npmCmd, ["run", "db:push"], "Local database is missing; initializing SQLite...");
  }

  if (await isPortOpen()) {
    log(`Port ${port} is already in use. Trying to open the existing server.`);
    openBrowser();
    return;
  }

  log(`Starting Next.js dev server at ${url}`);
  const server = spawn(process.execPath, [nextBin, "dev", "--hostname", host, "--port", String(port)], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOSTNAME: host },
    stdio: "inherit",
    shell: false,
  });

  const stop = () => {
    if (!server.killed) {
      server.kill("SIGINT");
    }
  };

  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  server.once("exit", (code, signal) => {
    if (signal) {
      log(`Server stopped by ${signal}.`);
      process.exit(0);
    }
    process.exit(code ?? 0);
  });

  try {
    await waitForHttp();
    openBrowser();
  } catch (error) {
    log(error.message);
    log(`The server may still be compiling. Open ${url} manually if it finishes later.`);
  }
}

main().catch((error) => {
  console.error(`[SeeSum] Failed: ${error.message}`);
  process.exit(1);
});
