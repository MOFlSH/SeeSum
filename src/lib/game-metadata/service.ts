/**
 * GameMetadataService - 游戏元数据外部数据源编排
 *
 * 参见 PRD 6.7 外部数据识别与调用开发方案
 * 页面只处理"候选结果选择"和"用户确认保存"，
 * 所有数据源差异、鉴权、限流、缓存、字段归一化都收敛在 Service 层。
 *
 * 调用流程（PRD 6.10）：
 *   1. 用户输入 query，可选选择平台
 *   2. 校验 query 长度至少 2
 *   3. 读取本地已启用数据源
 *   4. 并行调用 provider.search，设置整体超时和并发上限
 *   5. 所有 provider 输出统一候选结构
 *   6. 对候选做去重、评分、排序
 *   7. 返回前端展示
 */

import { prisma } from "@/lib/prisma";
import { indienovaProvider } from "./providers/indienova";
import { steamProvider } from "./providers/steam";
import { rawgProvider } from "./providers/rawg";
import { igdbProvider } from "./providers/igdb";
import { nlibProvider } from "./providers/nlib";
import { manualProvider } from "./providers/manual";
import { mergeCandidates, rankCandidates, scoreCandidate } from "./normalize";
import type {
  GameMetadataProvider,
  GameSearchParams,
  GameSearchResult,
  NormalizedGameCandidate,
  ProviderError,
  ProviderStatus
} from "./types";

const ALL_PROVIDERS: GameMetadataProvider[] = [
  indienovaProvider,
  steamProvider,
  rawgProvider,
  igdbProvider,
  nlibProvider,
  manualProvider
];

/** 搜索缓存 24 小时，详情缓存 7 天（PRD 6.15） */
const SEARCH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DETAILS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** 整体搜索超时 8 秒 */
const SEARCH_TOTAL_TIMEOUT_MS = 8000;

function providerReason(provider: GameMetadataProvider, enabled: boolean): string | undefined {
  if (enabled) return undefined;
  switch (provider.source) {
    case "indienova":
      return undefined;
    case "steam":
      return undefined; // Steam Store 搜索默认可用
    case "rawg":
      return "未配置 RAWG_API_KEY";
    case "igdb":
      return "未配置 IGDB_CLIENT_ID / IGDB_CLIENT_SECRET";
    case "nlib":
      return undefined; // 无鉴权，仅支持按 Switch Title ID 查询
    case "manual":
      return undefined;
    default:
      return undefined;
  }
}

export const GameMetadataService = {
  /**
   * 获取所有 provider 的启用状态
   */
  async getProviderStatuses(): Promise<ProviderStatus[]> {
    const statuses: ProviderStatus[] = [];
    for (const provider of ALL_PROVIDERS) {
      const enabled = await provider.enabled();
      statuses.push({
        source: provider.source,
        enabled,
        reason: providerReason(provider, enabled)
      });
    }
    return statuses;
  },

  /**
   * 搜索游戏（PRD 6.10）
   * 并行调用所有已启用 provider，合并、去重、评分、排序
   */
  async search(params: GameSearchParams): Promise<GameSearchResult> {
    const query = params.query?.trim();
    if (!query || query.length < 2) {
      return { candidates: [], errors: [], sources: [] };
    }

    // 读取缓存
    const cacheKey = `${query.toLowerCase()}|${params.platform ?? ""}|${params.region ?? ""}`;
    const cached = await readCache("search", cacheKey);
    if (cached) {
      return {
        candidates: rankCandidates(cached, params.limit),
        errors: [],
        sources: cached.map((c) => c.source)
      };
    }

    // 整体超时控制
    const overallController = new AbortController();
    const overallTimer = setTimeout(() => overallController.abort(), SEARCH_TOTAL_TIMEOUT_MS);
    if (params.signal) {
      params.signal.addEventListener("abort", () => overallController.abort(), { once: true });
    }

    const errors: ProviderError[] = [];
    const participatingSources: Array<NormalizedGameCandidate["source"]> = [];
    const allCandidates: NormalizedGameCandidate[] = [];

    // 并行调用所有已启用 provider
    const enabledProviders = await Promise.all(
      ALL_PROVIDERS.filter((p) => p.source !== "manual").map(async (p) => ({
        provider: p,
        enabled: await p.enabled()
      }))
    );

    const searchPromises = enabledProviders
      .filter(({ enabled }) => enabled)
      .map(async ({ provider }) => {
        try {
          const results = await provider.search({
            ...params,
            signal: overallController.signal
          });
          if (results.length > 0) participatingSources.push(provider.source);
          return { provider, results };
        } catch (e: any) {
          const errorType = classifyError(e);
          errors.push({
            source: provider.source,
            type: errorType,
            message: errorMessage(errorType, provider.source)
          });
          return { provider, results: [] as NormalizedGameCandidate[] };
        }
      });

    const results = await Promise.all(searchPromises);
    clearTimeout(overallTimer);

    for (const { results: candidates } of results) {
      allCandidates.push(...candidates);
    }

    // 评分
    const scored = allCandidates.map((c) => ({
      ...c,
      score: scoreCandidate(c, params)
    }));

    // 合并去重
    const merged = mergeCandidates(scored);

    // 排序截断
    const ranked = rankCandidates(merged, params.limit ?? 20);

    // 写入缓存
    await writeCache("search", cacheKey, ranked, SEARCH_CACHE_TTL_MS);

    return {
      candidates: ranked,
      errors,
      sources: Array.from(new Set(participatingSources))
    };
  },

  /**
   * 获取单个游戏详情（按 source + externalId）
   * 用于元数据刷新
   */
  async getDetails(source: string, externalId: string): Promise<NormalizedGameCandidate | null> {
    // 详情缓存
    const cacheKey = `${source}|${externalId}`;
    const cached = await readCache("details", cacheKey);
    if (cached && cached.length > 0) return cached[0];

    const provider = ALL_PROVIDERS.find((p) => p.source === source);
    if (!provider) return null;

    const enabled = await provider.enabled();
    if (!enabled) return null;

    const details = await provider.getDetails(externalId);
    if (details) {
      await writeCache("details", cacheKey, [details], DETAILS_CACHE_TTL_MS);
    }
    return details;
  },

  /**
   * 列出所有 provider（用于内部使用）
   */
  getProviders(): GameMetadataProvider[] {
    return ALL_PROVIDERS;
  }
};

// ===== 缓存读写 =====

async function readCache(kind: "search" | "details", cacheKey: string): Promise<NormalizedGameCandidate[] | null> {
  try {
    const row = await prisma.gameMetadataCache.findFirst({
      where: {
        source: kind,
        cacheKey,
        expiresAt: { gt: new Date() }
      },
      orderBy: { updatedAt: "desc" }
    });
    if (!row) return null;
    return JSON.parse(row.payload) as NormalizedGameCandidate[];
  } catch {
    return null;
  }
}

async function writeCache(kind: "search" | "details", cacheKey: string, payload: NormalizedGameCandidate[], ttlMs: number): Promise<void> {
  try {
    const expiresAt = new Date(Date.now() + ttlMs);
    const existing = await prisma.gameMetadataCache.findFirst({
      where: { source: kind, cacheKey }
    });
    if (existing) {
      await prisma.gameMetadataCache.update({
        where: { id: existing.id },
        data: { payload: JSON.stringify(payload), expiresAt, updatedAt: new Date() }
      });
    } else {
      await prisma.gameMetadataCache.create({
        data: { source: kind, cacheKey, payload: JSON.stringify(payload), expiresAt }
      });
    }
  } catch {
    // 缓存写入失败不影响搜索
  }
}

// ===== 错误分类 =====

function classifyError(e: any): ProviderError["type"] {
  if (e?.name === "AbortError") return "NETWORK_TIMEOUT";
  if (e?.status === 401 || e?.status === 403) return "UNAUTHORIZED";
  if (e?.status === 429) return "RATE_LIMITED";
  if (e?.status >= 500) return "PROVIDER_UNAVAILABLE";
  return "INVALID_RESPONSE";
}

function errorMessage(type: ProviderError["type"], source: string): string {
  switch (type) {
    case "CONFIG_MISSING":
      return `${source} 未配置 API Key`;
    case "NETWORK_TIMEOUT":
      return `${source} 请求超时`;
    case "RATE_LIMITED":
      return `${source} 被限流`;
    case "UNAUTHORIZED":
      return `${source} 鉴权失败`;
    case "PROVIDER_UNAVAILABLE":
      return `${source} 暂时不可用`;
    case "INVALID_RESPONSE":
      return `${source} 响应异常`;
    default:
      return `${source} 调用失败`;
  }
}
