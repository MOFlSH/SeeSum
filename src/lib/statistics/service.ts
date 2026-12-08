/**
 * 统计服务编排层
 *
 * - 按 scope 裁剪查询：单领域只拉该领域数据，overview 并行拉三领域摘要；
 * - 失败隔离：某一领域聚合失败时返回可展示错误状态，其他领域不受影响；
 * - DTO 只含可序列化数据（ISO 字符串），不包含 Date/Decimal/Prisma 实例；
 * - 首页摘要与统计页共用同一套纯计算，保证同名指标一致。
 */
import { buildAssetStatistics } from "./asset-statistics";
import { buildGameStatistics } from "./game-statistics";
import { prismaStatisticsRepository, type AssetRows, type StatisticsRepository } from "./repository";
import { buildBuckets, chooseGranularity } from "./range";
import { buildSubscriptionStatistics } from "./subscription-statistics";
import type { DomainStatistics, StatisticsFilters, StatisticsReport } from "./types";

type ServiceDeps = {
  trendsOnly?: boolean;
  repository?: StatisticsRepository;
  now?: Date;
};

/** 将分布项中的分类/位置 ID 替换为可读名称 */
function resolveAssetNames(domain: DomainStatistics, rows: AssetRows): DomainStatistics {
  if (!rows.categoryNames && !rows.locationNames) return domain;
  const categoryNames = rows.categoryNames ?? {};
  const locationNames = rows.locationNames ?? {};
  return {
    ...domain,
    distributions: domain.distributions.map((item) => {
      if (item.key.startsWith("category-")) {
        return { ...item, name: categoryNames[item.name] ?? item.name };
      }
      if (item.key.startsWith("location-")) {
        return { ...item, name: locationNames[item.name] ?? item.name };
      }
      return item;
    }),
  };
}

function emptyDomain(message: string): DomainStatistics {
  return {
    metrics: [],
    trends: {},
    distributions: [],
    rankings: [],
    quality: [],
    error: message,
  };
}

async function safe(build: () => Promise<DomainStatistics>): Promise<DomainStatistics> {
  try {
    return await build();
  } catch {
    return emptyDomain("该领域统计暂不可用，请稍后重试");
  }
}

export async function getStatisticsReport(
  filters: StatisticsFilters,
  deps: ServiceDeps = {},
): Promise<StatisticsReport> {
  const repository = deps.repository ?? prismaStatisticsRepository;
  const now = deps.now ?? new Date();
  const buckets = buildBuckets(filters);

  const meta = {
    generatedAt: now.toISOString(),
    scope: filters.scope,
    preset: filters.preset,
    from: filters.from.toISOString(),
    to: filters.to.toISOString(),
    granularity: chooseGranularity(filters.from, filters.to),
    comparison: filters.comparison,
  };

  if (filters.scope === "overview") {
    const [assets, subscriptions, games] = await Promise.all([
      safe(async () => {
        const rows = await repository.loadAssetRows();
        return resolveAssetNames(buildAssetStatistics({ ...rows, filters, buckets, now, trendsOnly: deps.trendsOnly }), rows);
      }),
      safe(async () => {
        const rows = await repository.loadSubscriptionRows();
        return buildSubscriptionStatistics({ ...rows, filters, buckets, now, trendsOnly: deps.trendsOnly });
      }),
      safe(async () => {
        const rows = await repository.loadGameRows();
        return buildGameStatistics({ ...rows, filters, buckets, now, trendsOnly: deps.trendsOnly });
      }),
    ]);
    return { meta, overview: { assets, subscriptions, games } };
  }

  let domain: DomainStatistics;
  if (filters.scope === "assets") {
    domain = await safe(async () => {
      const rows = await repository.loadAssetRows();
      return resolveAssetNames(buildAssetStatistics({ ...rows, filters, buckets, now, trendsOnly: deps.trendsOnly }), rows);
    });
  } else if (filters.scope === "subscriptions") {
    domain = await safe(async () => {
      const rows = await repository.loadSubscriptionRows();
      return buildSubscriptionStatistics({ ...rows, filters, buckets, now, trendsOnly: deps.trendsOnly });
    });
  } else {
    domain = await safe(async () => {
      const rows = await repository.loadGameRows();
      return buildGameStatistics({ ...rows, filters, buckets, now, trendsOnly: deps.trendsOnly });
    });
  }

  return { meta, domain };
}

/**
 * 首页分域摘要：与统计页使用同一套纯计算。
 * 结束日取 now 当天，范围取「今年」，保证与统计页同结束日时指标一致。
 */
export async function getDashboardStatistics(deps: ServiceDeps = {}): Promise<{
  assets: DomainStatistics;
  subscriptions: DomainStatistics;
  games: DomainStatistics;
}> {
  const now = deps.now ?? new Date();
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const filters: StatisticsFilters = {
    scope: "overview",
    preset: "year",
    from,
    to,
    comparison: "none",
  };
  const report = await getStatisticsReport(filters, deps);
  return report.overview!;
}
