/**
 * 订阅列表的本地筛选条件（列表组件与回归测试共用）
 *
 * 搜索、标签、来源、付款方式由服务端按 URL 参数筛选；这里负责无法用 SQL 表达、
 * 又必须和顶部数量保持一致的条件：计费周期、续费模式与订阅状态语义。
 * 单独成模块是为了让测试跑和页面完全相同的判定，而不是复刻一份。
 */
import { isAutoRenewPlan, matchesSubscriptionStatusFilter, renewalModeOf } from "./subscription-state";

export type SubscriptionListFilterAsset = {
  status?: string | null;
  subStatus?: string | null;
  billingCycle?: string | null;
  renewalMode?: string | null;
  autoRenew?: boolean | null;
  purchaseDate?: string | Date | null;
  nextRenewalDate?: string | Date | null;
  renewalPrice?: number | null;
  serviceExpiresAt?: string | Date | null;
  upcomingBills?: Array<{ billDate: string | Date; amount: number; status?: string | null }>;
};

export type SubscriptionListFilterValues = {
  billingCycle: string;
  autoRenew: string;
  status: string;
};

/** 除状态以外的本地条件：周期与续费模式。 */
export function matchesSubscriptionListBaseFilters(
  asset: SubscriptionListFilterAsset,
  filters: Pick<SubscriptionListFilterValues, "billingCycle" | "autoRenew">,
  now = new Date()
) {
  // 计费周期：UNKNOWN 表示「未填写」，对应数据库空值
  if (filters.billingCycle && (asset.billingCycle || "UNKNOWN") !== filters.billingCycle) return false;
  if (filters.autoRenew) {
    const auto = filters.autoRenew === "true";
    if (asset.billingCycle === "ONE_TIME") return false;
    // 「自动续费」只算有续费安排且模式为 auto 的订阅；「手动续费」是其它所有非自动模式，
    // 这样暂停中但仍保存 auto 模式的记录不会同时出现在两栏。
    if (auto ? !isAutoRenewPlan(asset, now) : renewalModeOf(asset) === "auto") return false;
  }
  return true;
}

/** 页面最终展示的集合：本地条件 + 状态语义（与顶部数量用同一个判定）。 */
export function matchesSubscriptionListFilters(
  asset: SubscriptionListFilterAsset,
  filters: SubscriptionListFilterValues,
  now = new Date()
) {
  if (!matchesSubscriptionListBaseFilters(asset, filters, now)) return false;
  if (!filters.status) return true;
  return matchesSubscriptionStatusFilter(asset, filters.status, now, asset.upcomingBills);
}
