import { signedDaysBetween } from "@/lib/date";

type AccessRecord = {
  id?: string;
  parentAddOnId?: string | null;
  accessStatus?: string | null;
  accessExpiresAt?: Date | string | null;
  deletedAt?: Date | string | null;
  refunds?: Array<{ endsAccess?: boolean; deletedAt?: Date | string | null }>;
};

/** 使用权只由内容及其季票决定，不随实体本体卖出、归还而自动失效。 */
export function addOnAccess(record: AccessRecord, siblings: AccessRecord[] = [], now = new Date()) {
  const parent = record.parentAddOnId ? siblings.find((item) => item.id === record.parentAddOnId) : undefined;
  const chain = parent ? [record, parent] : [record];
  const expiry = chain.map((item) => item.accessExpiresAt).filter((value): value is Date | string => Boolean(value))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())[0] ?? null;
  const daysRemaining = expiry ? signedDaysBetween(now, expiry) : null;
  if (chain.some((item) => item.refunds?.some((refund) => !refund.deletedAt && refund.endsAccess))) {
    return { state: "ended" as const, label: parent?.refunds?.some((item) => !item.deletedAt && item.endsAccess) ? "季票退款后失效" : "退款后失效", expiry, daysRemaining };
  }
  if (parent?.deletedAt || (record.parentAddOnId && !parent)) return { state: "ended" as const, label: "关联季票不可用", expiry, daysRemaining };
  if (chain.some((item) => item.accessStatus === "ENDED")) return { state: "ended" as const, label: parent?.accessStatus === "ENDED" ? "季票权益已失效" : "已失效", expiry, daysRemaining };
  if (daysRemaining != null && daysRemaining < 0) return { state: "expired" as const, label: "已到期", expiry, daysRemaining };
  if (daysRemaining === 0) return { state: "expiring" as const, label: "今日到期", expiry, daysRemaining };
  if (daysRemaining != null && daysRemaining <= 30) return { state: "expiring" as const, label: `剩余 ${daysRemaining} 天`, expiry, daysRemaining };
  return { state: chain.some((item) => item.accessStatus === "AVAILABLE") || expiry ? "available" as const : "unknown" as const, label: expiry ? "有效期内" : "可用", expiry, daysRemaining };
}
