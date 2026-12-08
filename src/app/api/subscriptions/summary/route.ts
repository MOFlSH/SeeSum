import { NextResponse } from "next/server";
import { prismaStatisticsRepository } from "@/lib/statistics/repository";
import { buildSubscriptionStatistics } from "@/lib/statistics/subscription-statistics";

export const dynamic = "force-dynamic";

export async function GET() {
  const now = new Date();
  const rows = await prismaStatisticsRepository.loadSubscriptionRows();
  const report = buildSubscriptionStatistics({ ...rows, now, buckets: [], summaryOnly: true, filters: {
    scope: "subscriptions", preset: "year", comparison: "none",
    from: new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), to: now
  } });
  return NextResponse.json({ metrics: Object.fromEntries(report.metrics.map(m => [m.key, m.value])), quality: report.quality });
}
