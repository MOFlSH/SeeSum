import { StatisticsShell } from "@/components/statistics/statistics-shell";
import { prismaStatisticsRepository } from "@/lib/statistics/repository";
import { parseStatisticsFilters } from "@/lib/statistics/range";
import { getStatisticsReport } from "@/lib/statistics/service";
import type { StatisticsFilters } from "@/lib/statistics/types";

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const now = new Date();
  const earliest = params.preset === "all" ? await prismaStatisticsRepository.earliestEventDate() : null;
  const parsed = parseStatisticsFilters(params, now, earliest);

  // 自定义范围校验失败时回落「近 30 天」
  let filters: StatisticsFilters;
  if (parsed.ok) {
    filters = parsed.filters;
  } else {
    const fallback = parseStatisticsFilters({ preset: "30d" }, now, earliest);
    filters = fallback.ok ? fallback.filters : (() => {
      const to = new Date(now);
      to.setUTCHours(0, 0, 0, 0);
      return { scope: "overview" as const, preset: "30d" as const, from: new Date(to.getTime() - 29 * 86400000), to, comparison: "none" as const };
    })();
  }

  const report = await getStatisticsReport(filters, { repository: prismaStatisticsRepository, now });

  return <StatisticsShell report={report} />;
}
