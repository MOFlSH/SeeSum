export type DashboardInsightType = "即将续费" | "保修到期" | "续费逾期" | "保修逾期";

export type DashboardInsightItem = {
  id: string;
  assetId: string;
  title: string;
  type: DashboardInsightType;
  amount?: number;
  date: string;
  daysRemaining: number;
  href: string;
};

export type DashboardInsightGroup = {
  title: string;
  icon: string;
  items: DashboardInsightItem[];
};

export function isOverdueDashboardInsight(item: DashboardInsightItem) {
  return item.type === "续费逾期" || item.type === "保修逾期";
}

export function dashboardInsightDismissKey(item: DashboardInsightItem) {
  return `${item.type}:${item.assetId}:${item.date}`;
}

export function groupDashboardInsightItems(items: DashboardInsightItem[]): DashboardInsightGroup[] {
  return [
    { title: "即将续费", icon: "calendar-check", items: items.filter((item) => item.type === "即将续费") },
    { title: "即将到期", icon: "notification-3", items: items.filter((item) => item.type === "保修到期") },
    { title: "已逾期", icon: "alarm-warning", items: items.filter(isOverdueDashboardInsight) }
  ].filter((group) => group.items.length > 0);
}

export function filterDismissedInsightGroups(groups: DashboardInsightGroup[], dismissedKeys: ReadonlySet<string>) {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !isOverdueDashboardInsight(item) || !dismissedKeys.has(dashboardInsightDismissKey(item)))
    }))
    .filter((group) => group.items.length > 0);
}

export function collectOverdueDismissKeys(groups: DashboardInsightGroup[]) {
  return groups.flatMap((group) => group.items.filter(isOverdueDashboardInsight).map(dashboardInsightDismissKey));
}

export function countInsightItems(groups: DashboardInsightGroup[]) {
  return groups.reduce((sum, group) => sum + group.items.length, 0);
}
