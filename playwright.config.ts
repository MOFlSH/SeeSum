import { defineConfig } from "@playwright/test";

// 固定使用隔离的 E2E 数据库，测试进程与 webServer 注入同一个 DATABASE_URL
const databaseUrl = "file:./data/seesum-e2e.db";
process.env.DATABASE_URL = databaseUrl;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:7334",
    locale: "zh-CN",
    // 使用系统已安装的 Edge，避免下载 Chromium（离线/弱网环境更可靠）
    channel: "msedge",
  },
  webServer: {
    command: "npx next start -p 7334",
    url: "http://127.0.0.1:7334",
    env: { ...process.env, DATABASE_URL: databaseUrl },
    reuseExistingServer: true,
    timeout: 180000,
  },
});
