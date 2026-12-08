import { NextResponse } from "next/server";
import { getStatisticsReport } from "@/lib/statistics/service";
import { parseStatisticsFilters } from "@/lib/statistics/range";
import { prismaStatisticsRepository } from "@/lib/statistics/repository";

/**
 * GET /api/games/metrics
 * 游戏域统计摘要（Task 10 迁移到新统计实现，替代旧 game-metrics.ts）。
 *
 * 参数：
 *   type=summary  → 核心指标（默认）
 *   type=trend    → 现金流趋势（购入 / 追加消费 / 回收 / 净支出）
 *
 * 口径与首页、/insights 完全一致（同一套 buildGameStatistics）。
 */
function toDomainMetric(report: { domain?: { metrics: Array<{ key: string; value: number | null }> } }, key: string) {
  return report.domain?.metrics.find((m) => m.key === key)?.value ?? null;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") ?? "summary";
    const now = new Date();

    const parsed = parseStatisticsFilters({ scope: "games", preset: "all" }, now);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const report = await getStatisticsReport(parsed.filters, { repository: prismaStatisticsRepository, now });

    if (type === "summary") {
      return NextResponse.json({
        totalInvested: toDomainMetric(report, "total-invested"),
        currentInvested: toDomainMetric(report, "current-invested"),
        currentCollectionCount: toDomainMetric(report, "current-collection-count"),
        activeOwnershipCount: toDomainMetric(report, "active-ownership-count"),
        wishlistCount: toDomainMetric(report, "wishlist-count"),
        periodNetSpend: toDomainMetric(report, "period-net-spend"),
        realCost: toDomainMetric(report, "real-cost"),
        recovered: toDomainMetric(report, "recovered"),
        recoveryRate: toDomainMetric(report, "recovery-rate"),
        completionRate: toDomainMetric(report, "completion-rate"),
        ratedAverage: toDomainMetric(report, "rated-average"),
        paidAveragePrice: toDomainMetric(report, "paid-average-price"),
        paidMedianPrice: toDomainMetric(report, "paid-median-price"),
        duplicatePurchaseCount: toDomainMetric(report, "duplicate-purchase-count"),
        duplicatePurchaseInvested: toDomainMetric(report, "duplicate-purchase-invested")
      });
    }

    if (type === "trend") {
      const trend = report.domain?.trends["cash-flow"] ?? [];
      return NextResponse.json({
        trend: trend.map((point) => ({
          label: point.label,
          purchase: point.values["purchase"] ?? 0,
          addon: point.values["addon"] ?? 0,
          recovery: point.values["recovery"] ?? 0,
          net: point.values["net"] ?? 0
        }))
      });
    }

    return NextResponse.json({ error: "Unknown type" }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
