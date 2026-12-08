/**
 * GameIntegrationConfigService - 外部数据源本地配置管理
 *
 * 参见 PRD 6.14.4 / 6.14.5
 *
 * 配置读取优先级：
 *   1. IntegrationSetting 表中用户保存的 UI 配置（加密存储）
 *   2. process.env 中的环境变量配置
 *   3. 默认空配置
 *
 * 服务端调用，不向浏览器返回明文密钥。
 */

import { prisma } from "@/lib/prisma";
import { decryptValue, encryptValue, maskValue } from "./encryption";

// ===== 类型定义 =====

export type IntegrationProvider = "steam" | "rawg" | "igdb";

export type IntegrationFieldKey =
  | "steamWebApiKey"
  | "steamId64"
  | "rawgApiKey"
  | "igdbClientId"
  | "igdbClientSecret"
  | "igdbAccessToken";

export type GameMetadataConfig = {
  steamWebApiKey: string | null;
  defaultSteamId64: string | null;
  rawgApiKey: string | null;
  igdbClientId: string | null;
  igdbClientSecret: string | null;
};

export type IntegrationFieldView = {
  key: IntegrationFieldKey;
  configured: boolean;
  preview?: string | null;
  source: "ui" | "env" | "none";
};

export type IntegrationProviderView = {
  provider: IntegrationProvider;
  enabled: boolean;
  configured: boolean;
  source: "ui" | "env" | "mixed" | "none";
  status: "ok" | "missing" | "invalid" | "failed" | "untested";
  lastTestedAt?: string | null;
  lastErrorType?: string | null;
  lastErrorMessage?: string | null;
  tokenExpiresAt?: string | null; // 仅 IGDB
  fields: IntegrationFieldView[];
};

export type TestResult = {
  ok: boolean;
  status: "ok" | "missing" | "invalid" | "failed";
  errorType?: "CONFIG_MISSING" | "UNAUTHORIZED" | "RATE_LIMITED" | "NETWORK_TIMEOUT" | "PROVIDER_UNAVAILABLE" | "INVALID_RESPONSE";
  errorMessage?: string;
};

// ===== 字段映射 =====

const FIELD_TO_ENV: Record<IntegrationFieldKey, string | null> = {
  steamWebApiKey: "STEAM_WEB_API_KEY",
  steamId64: null, // SteamID 仅在 UI 配置
  rawgApiKey: "RAWG_API_KEY",
  igdbClientId: "IGDB_CLIENT_ID",
  igdbClientSecret: "IGDB_CLIENT_SECRET",
  igdbAccessToken: null // token 不读 env
};

const PROVIDER_FIELDS: Record<IntegrationProvider, IntegrationFieldKey[]> = {
  steam: ["steamWebApiKey", "steamId64"],
  rawg: ["rawgApiKey"],
  igdb: ["igdbClientId", "igdbClientSecret"]
};

// ===== 内部读取：返回明文配置（仅服务端使用） =====

async function readUiValue(key: IntegrationFieldKey): Promise<string | null> {
  const provider = fieldToProvider(key);
  if (!provider) return null;
  try {
    const row = await prisma.integrationSetting.findUnique({
      where: { provider_key: { provider, key } }
    });
    if (!row) return null;
    const plain = decryptValue(row.valueEncrypted);
    return plain || null;
  } catch {
    return null;
  }
}

function readEnvValue(key: IntegrationFieldKey): string | null {
  const envName = FIELD_TO_ENV[key];
  if (!envName) return null;
  return process.env[envName]?.trim() || null;
}

/**
 * 读取单个字段的明文值（UI 优先 > env > 空）
 * 仅在服务端调用，绝不返回到浏览器
 */
async function readPlainValue(key: IntegrationFieldKey): Promise<{ value: string | null; source: "ui" | "env" | "none" }> {
  const uiValue = await readUiValue(key);
  if (uiValue) return { value: uiValue, source: "ui" };
  const envValue = readEnvValue(key);
  if (envValue) return { value: envValue, source: "env" };
  return { value: null, source: "none" };
}

function fieldToProvider(key: IntegrationFieldKey): IntegrationProvider | null {
  for (const [provider, keys] of Object.entries(PROVIDER_FIELDS)) {
    if (keys.includes(key)) return provider as IntegrationProvider;
  }
  return null;
}

// ===== 公共 API =====

export const GameIntegrationConfigService = {
  /**
   * 读取完整配置（明文，服务端使用）
   * 用于 provider 调用，UI > env > 空
   */
  async getConfig(): Promise<GameMetadataConfig> {
    const [steamWebApiKey, steamId64, rawgApiKey, igdbClientId, igdbClientSecret] = await Promise.all([
      readPlainValue("steamWebApiKey"),
      readPlainValue("steamId64"),
      readPlainValue("rawgApiKey"),
      readPlainValue("igdbClientId"),
      readPlainValue("igdbClientSecret")
    ]);

    return {
      steamWebApiKey: steamWebApiKey.value,
      defaultSteamId64: steamId64.value,
      rawgApiKey: rawgApiKey.value,
      igdbClientId: igdbClientId.value,
      igdbClientSecret: igdbClientSecret.value
    };
  },

  /**
   * 读取默认 SteamID64（用于 Steam 库导入自动填充）
   */
  async getDefaultSteamId64(): Promise<string | null> {
    const { value } = await readPlainValue("steamId64");
    return value;
  },

  /**
   * 获取三个数据源的脱敏视图（用于前端展示）
   * 不返回明文密钥，只返回掩码预览
   */
  async getProviderViews(): Promise<IntegrationProviderView[]> {
    const providers: IntegrationProvider[] = ["steam", "rawg", "igdb"];
    const views: IntegrationProviderView[] = [];

    for (const provider of providers) {
      const fieldKeys = PROVIDER_FIELDS[provider];
      const fields: IntegrationFieldView[] = [];

      let hasUi = false;
      let hasEnv = false;
      let allConfigured = true;

      for (const key of fieldKeys) {
        const uiRow = await readUiRow(key);
        const envVal = readEnvValue(key);

        let configured = false;
        let source: "ui" | "env" | "none" = "none";
        let preview: string | null = null;

        if (uiRow) {
          configured = true;
          source = "ui";
          hasUi = true;
          preview = uiRow.valuePreview ?? "••••";
        } else if (envVal) {
          configured = true;
          source = "env";
          hasEnv = true;
          preview = maskValue(envVal);
        } else {
          allConfigured = false;
        }

        fields.push({ key, configured, preview, source });
      }

      // IGDB 还需要展示 token 状态
      let tokenExpiresAt: string | null = null;
      if (provider === "igdb") {
        const tokenRow = await readUiRow("igdbAccessToken");
        if (tokenRow?.expiresAt) {
          tokenExpiresAt = tokenRow.expiresAt.toISOString();
        }
      }

      // 读取最后测试状态
      const lastTest = await readLastTestStatus(provider);

      // 判断 enabled：steam store 始终可用，steam web api 需要 key，rawg 需要 key，igdb 需要 id+secret
      const enabled = computeEnabled(provider, fields);

      const sourceOverall: "ui" | "env" | "mixed" | "none" =
        hasUi && hasEnv ? "mixed" : hasUi ? "ui" : hasEnv ? "env" : "none";

      views.push({
        provider,
        enabled,
        configured: allConfigured,
        source: sourceOverall,
        status: lastTest.status,
        lastTestedAt: lastTest.lastTestedAt,
        lastErrorType: lastTest.lastErrorType,
        lastErrorMessage: lastTest.lastErrorMessage,
        tokenExpiresAt,
        fields
      });
    }

    return views;
  },

  /**
   * 保存某个 provider 的字段（PRD 6.14.6 PUT）
   * 只保存非空字段；空值表示清除该字段
   */
  async saveProvider(
    provider: IntegrationProvider,
    input: Partial<Record<IntegrationFieldKey, string>>
  ): Promise<void> {
    const allowedKeys = PROVIDER_FIELDS[provider];
    for (const key of allowedKeys) {
      const rawValue = input[key];
      // undefined 表示不修改；空字符串表示清除
      if (rawValue === undefined) continue;

      const trimmed = rawValue.trim();
      if (!trimmed) {
        // 清除该字段
        await prisma.integrationSetting.deleteMany({
          where: { provider, key }
        });
        continue;
      }

      // IGDB 字段成对校验：保存时只校验单个字段，启用状态由 computeEnabled 判断
      const encrypted = encryptValue(trimmed);
      const preview = maskValue(trimmed);

      await prisma.integrationSetting.upsert({
        where: { provider_key: { provider, key } },
        create: {
          provider,
          key,
          valueEncrypted: encrypted,
          valuePreview: preview,
          source: "ui",
          lastStatus: "untested"
        },
        update: {
          valueEncrypted: encrypted,
          valuePreview: preview,
          source: "ui",
          // 修改密钥后重置测试状态
          lastStatus: "untested",
          lastErrorType: null,
          lastErrorMessage: null
        }
      });
    }

    // IGDB 修改 Client ID/Secret 后清除旧 access token
    if (provider === "igdb" && (input.igdbClientId !== undefined || input.igdbClientSecret !== undefined)) {
      await prisma.integrationSetting.deleteMany({
        where: { provider: "igdb", key: "igdbAccessToken" }
      });
    }
  },

  /**
   * 清除某个 provider 的全部 UI 配置（PRD 6.14.6 DELETE）
   * 不删除 .env.local
   */
  async clearProvider(provider: IntegrationProvider): Promise<void> {
    await prisma.integrationSetting.deleteMany({
      where: { provider }
    });
  },

  /**
   * 更新某个 provider 的测试结果
   */
  async updateTestResult(
    provider: IntegrationProvider,
    result: TestResult
  ): Promise<void> {
    const now = new Date();
    // 更新该 provider 下所有字段的状态
    await prisma.integrationSetting.updateMany({
      where: { provider },
      data: {
        lastTestedAt: now,
        lastStatus: result.status,
        lastErrorType: result.errorType ?? null,
        lastErrorMessage: result.errorMessage ?? null
      }
    });
  },

  /**
   * 保存 IGDB access token（PRD 6.14.4）
   * 用于 IGDB token 刷新后持久化
   */
  async saveIgdbToken(accessToken: string, expiresInSec: number): Promise<void> {
    const expiresAt = new Date(Date.now() + expiresInSec * 1000);
    const encrypted = encryptValue(accessToken);
    const preview = maskValue(accessToken);

    await prisma.integrationSetting.upsert({
      where: { provider_key: { provider: "igdb", key: "igdbAccessToken" } },
      create: {
        provider: "igdb",
        key: "igdbAccessToken",
        valueEncrypted: encrypted,
        valuePreview: preview,
        source: "ui",
        expiresAt
      },
      update: {
        valueEncrypted: encrypted,
        valuePreview: preview,
        expiresAt
      }
    });
  },

  /**
   * 读取 IGDB access token（如果存在且未过期）
   */
  async readIgdbToken(): Promise<{ token: string; expiresAt: Date } | null> {
    try {
      const row = await prisma.integrationSetting.findUnique({
        where: { provider_key: { provider: "igdb", key: "igdbAccessToken" } }
      });
      if (!row?.expiresAt) return null;
      if (row.expiresAt <= new Date()) return null;
      const plain = decryptValue(row.valueEncrypted);
      if (!plain) return null;
      return { token: plain, expiresAt: row.expiresAt };
    } catch {
      return null;
    }
  },

  /**
   * 清除 IGDB access token（用于强制刷新）
   */
  async clearIgdbToken(): Promise<void> {
    await prisma.integrationSetting.deleteMany({
      where: { provider: "igdb", key: "igdbAccessToken" }
    });
  }
};

// ===== 内部辅助 =====

async function readUiRow(key: IntegrationFieldKey) {
  const provider = fieldToProvider(key);
  if (!provider) return null;
  try {
    return await prisma.integrationSetting.findUnique({
      where: { provider_key: { provider, key } }
    });
  } catch {
    return null;
  }
}

async function readLastTestStatus(provider: IntegrationProvider): Promise<{
  status: "ok" | "missing" | "invalid" | "failed" | "untested";
  lastTestedAt: string | null;
  lastErrorType: string | null;
  lastErrorMessage: string | null;
}> {
  try {
    const row = await prisma.integrationSetting.findFirst({
      where: { provider },
      orderBy: { lastTestedAt: "desc" }
    });
    if (!row?.lastStatus || row.lastStatus === "untested") {
      return {
        status: "untested",
        lastTestedAt: null,
        lastErrorType: null,
        lastErrorMessage: null
      };
    }
    return {
      status: row.lastStatus as "ok" | "missing" | "invalid" | "failed",
      lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
      lastErrorType: row.lastErrorType ?? null,
      lastErrorMessage: row.lastErrorMessage ?? null
    };
  } catch {
    return {
      status: "untested",
      lastTestedAt: null,
      lastErrorType: null,
      lastErrorMessage: null
    };
  }
}

function computeEnabled(provider: IntegrationProvider, fields: IntegrationFieldView[]): boolean {
  if (provider === "steam") {
    // Steam Store 搜索始终可用；Steam Web API 需要 key
    // 这里 enabled 表示该 provider 整体可用（至少能做某些事）
    // 实际搜索时 steamProvider.enabled() 始终返回 true
    return true;
  }
  if (provider === "rawg") {
    const keyField = fields.find((f) => f.key === "rawgApiKey");
    return !!keyField?.configured;
  }
  if (provider === "igdb") {
    const idField = fields.find((f) => f.key === "igdbClientId");
    const secretField = fields.find((f) => f.key === "igdbClientSecret");
    return !!(idField?.configured && secretField?.configured);
  }
  return false;
}
