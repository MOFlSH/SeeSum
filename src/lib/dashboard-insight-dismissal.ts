export type DashboardInsightType = "即将续费" | "保修到期" | "续费逾期" | "保修逾期" | "权益到期" | "权益已到期" | "用户提醒";

export type DashboardInsightItem = {
  id: string;
  assetId: string | null;
  reminderId?: string;
  assetName?: string;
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
  return item.type === "续费逾期" || item.type === "保修逾期" || item.type === "权益已到期";
}

export function dashboardInsightLabel(item: DashboardInsightItem) {
  if (item.type === "保修逾期") return "保修已结束";
  if (item.type === "续费逾期") return "付款日期已过";
  if (item.type === "即将续费") return "预计付款";
  if (item.type === "用户提醒") return item.daysRemaining < 0 ? "待办已到期" : "待办提醒";
  return item.type;
}

function groupOrder(item: DashboardInsightItem) {
  if (item.daysRemaining <= 0 && (item.type === "用户提醒" || item.type === "续费逾期")) return 0;
  return item.daysRemaining >= 0 ? 1 : 2;
}

export function compareDashboardInsightItems(a: DashboardInsightItem, b: DashboardInsightItem) {
  const groupDifference = groupOrder(a) - groupOrder(b);
  if (groupDifference) return groupDifference;
  const dayDifference = a.daysRemaining < 0 && b.daysRemaining < 0
    ? b.daysRemaining - a.daysRemaining : a.daysRemaining - b.daysRemaining;
  return dayDifference || a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
}

export function dashboardInsightDismissKey(item: DashboardInsightItem) {
  return `${item.type}:${item.assetId}:${item.date}`;
}

export function groupDashboardInsightItems(items: DashboardInsightItem[]): DashboardInsightGroup[] {
  const ordered = [...items].sort(compareDashboardInsightItems);
  return [
    { title: "待处理", icon: "alarm-warning", items: ordered.filter(item => groupOrder(item) === 0) },
    { title: "接下来 30 天", icon: "calendar-check", items: ordered.filter(item => groupOrder(item) === 1) },
    { title: "最近到期", icon: "notification-3", items: ordered.filter(item => groupOrder(item) === 2) }
  ].filter(group => group.items.length > 0);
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
