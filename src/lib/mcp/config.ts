/**
 * MCP 运行时配置。
 *
 * 读取优先级（与游戏数据源一致）：
 *   1. 设置页保存到 IntegrationSetting 的配置（AES-GCM 加密）
 *   2. .env.local / 进程环境变量
 *
 * 设置页开启后立即生效，不需要重启 SeeSum；env 配置继续兼容既有部署。
 */

import { randomBytes } from "node:crypto";
import { decryptValue, encryptValue, maskValue } from "@/lib/game-metadata/encryption";
import { prisma } from "@/lib/prisma";

const PROVIDER = "mcp";
const TOKEN_KEY = "token";
const READ_ONLY_KEY = "readOnly";

export const MCP_MIN_TOKEN_LENGTH = 32;

export class McpConfigError extends Error {}

export type McpSettingsSource = "ui" | "env" | "none";

export type McpConfig = {
  token: string | null;
  readOnly: boolean;
  source: McpSettingsSource;
  uiConfigured: boolean;
  envConfigured: boolean;
};

/** 只返回脱敏信息，用于设置页首屏渲染。 */
export type McpSettingsView = {
  enabled: boolean;
  readOnly: boolean;
  source: McpSettingsSource;
  tokenPreview: string | null;
  uiConfigured: boolean;
  envConfigured: boolean;
};

type McpEnvironment = Record<string, string | undefined>;

function isUsableToken(token: string | null | undefined): token is string {
  return (token?.trim().length ?? 0) >= MCP_MIN_TOKEN_LENGTH;
}

async function readSettingRows() {
  try {
    const rows = await prisma.integrationSetting.findMany({
      where: { provider: PROVIDER, key: { in: [TOKEN_KEY, READ_ONLY_KEY] } },
      select: { key: true, valueEncrypted: true }
    });
    return rows;
  } catch {
    // 数据库尚未初始化时不要让 MCP 页面和路由整体失败，退回 env 配置。
    return [];
  }
}

function decodeUiToken(rows: Awaited<ReturnType<typeof readSettingRows>>) {
  const row = rows.find((item) => item.key === TOKEN_KEY);
  if (!row) return null;
  const value = decryptValue(row.valueEncrypted).trim();
  return isUsableToken(value) ? value : null;
}

function decodeUiReadOnly(rows: Awaited<ReturnType<typeof readSettingRows>>): boolean | null {
  const row = rows.find((item) => item.key === READ_ONLY_KEY);
  if (!row) return null;
  const value = decryptValue(row.valueEncrypted).trim();
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

export async function resolveMcpConfig(env: McpEnvironment = process.env): Promise<McpConfig> {
  const rows = await readSettingRows();
  const uiToken = decodeUiToken(rows);
  const uiReadOnly = decodeUiReadOnly(rows);
  const envToken = env.SEESUM_MCP_TOKEN?.trim() ?? "";
  const token = uiToken ?? (isUsableToken(envToken) ? envToken : null);

  return {
    token,
    readOnly: token ? (uiReadOnly ?? env.SEESUM_MCP_READ_ONLY === "true") : false,
    source: uiToken ? "ui" : token ? "env" : "none",
    uiConfigured: Boolean(uiToken || uiReadOnly !== null),
    envConfigured: isUsableToken(envToken)
  };
}

export async function getMcpSettingsView(env: McpEnvironment = process.env): Promise<McpSettingsView> {
  const config = await resolveMcpConfig(env);
  return {
    enabled: Boolean(config.token),
    readOnly: config.readOnly,
    source: config.source,
    tokenPreview: config.token ? maskValue(config.token) : null,
    uiConfigured: config.uiConfigured,
    envConfigured: config.envConfigured
  };
}

/** 开启 MCP；已有可用令牌时沿用，避免每次开启都让旧客户端失效。 */
export async function enableMcp(options: { readOnly?: boolean } = {}): Promise<{ token: string; readOnly: boolean }> {
  const rows = await readSettingRows();
  const existing = decodeUiToken(rows);
  const token = existing ?? randomBytes(32).toString("hex");
  if (!existing) await saveToken(token);
  if (options.readOnly !== undefined) await saveReadOnly(options.readOnly);
  return { token, readOnly: options.readOnly ?? decodeUiReadOnly(rows) ?? false };
}

export async function rotateMcpToken(): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await saveToken(token);
  return token;
}

export async function setMcpReadOnly(readOnly: boolean, env: McpEnvironment = process.env) {
  const config = await resolveMcpConfig(env);
  if (!config.token) throw new McpConfigError("请先开启 MCP，再设置只读模式");
  await saveReadOnly(readOnly);
}

/** 清除设置页配置；env 中仍配置令牌时 MCP 会继续按 env 生效。 */
export async function disableMcp(): Promise<void> {
  await prisma.integrationSetting.deleteMany({ where: { provider: PROVIDER } });
}

/** 仅用于设置页的显式“显示令牌/测试连接/复制配置”操作。 */
export async function revealMcpToken(env: McpEnvironment = process.env): Promise<string | null> {
  return (await resolveMcpConfig(env)).token;
}

async function saveToken(token: string) {
  const encrypted = encryptValue(token);
  await prisma.integrationSetting.upsert({
    where: { provider_key: { provider: PROVIDER, key: TOKEN_KEY } },
    create: {
      provider: PROVIDER,
      key: TOKEN_KEY,
      valueEncrypted: encrypted,
      valuePreview: maskValue(token),
      source: "ui"
    },
    update: {
      valueEncrypted: encrypted,
      valuePreview: maskValue(token),
      source: "ui"
    }
  });
}

async function saveReadOnly(readOnly: boolean) {
  const value = readOnly ? "true" : "false";
  const encrypted = encryptValue(value);
  await prisma.integrationSetting.upsert({
    where: { provider_key: { provider: PROVIDER, key: READ_ONLY_KEY } },
    create: {
      provider: PROVIDER,
      key: READ_ONLY_KEY,
      valueEncrypted: encrypted,
      valuePreview: value,
      source: "ui"
    },
    update: {
      valueEncrypted: encrypted,
      valuePreview: value,
      source: "ui"
    }
  });
}
