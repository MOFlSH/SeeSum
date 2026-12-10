import { SubscriptionManager, type SubscriptionListQuery } from "@/components/subscription-manager";

const statusValues = ["ACTIVE", "UPCOMING", "OVERDUE", "EXPIRED", "RETIRED", "NOT_STARTED"];
const autoRenewValues = ["true", "false"];

function readParam(params: Record<string, string | string[] | undefined>, key: string) {
  const value = params[key];
  // 不裁剪：付款方式等取值可能带空格，裁剪后与数据库中的值对不上。
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  // 统计图表、排行与提醒里的链接直接带筛选参数，这里是列表唯一的 URL 来源。
  const initialFilters: SubscriptionListQuery = {
    search: readParam(params, "search"),
    status: statusValues.includes(readParam(params, "status")) ? readParam(params, "status") : "",
    billingCycle: readParam(params, "billingCycle"),
    autoRenew: autoRenewValues.includes(readParam(params, "autoRenew")) ? readParam(params, "autoRenew") : "",
    tagId: readParam(params, "tagId"),
    subscriptionSource: readParam(params, "subscriptionSource"),
    paymentMethod: readParam(params, "paymentMethod")
  };
  return <SubscriptionManager initialFilters={initialFilters} />;
}
