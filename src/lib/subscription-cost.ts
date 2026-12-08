import { positiveDaysBetween } from "@/lib/date";

export type SubscriptionBillCostInput = {
  amount: number;
  status?: string | null;
  periodStart?: Date | string | null;
  periodEnd?: Date | string | null;
};

export type SubscriptionCostInput = {
  price: number;
  billingCycle?: string | null;
  subStatus?: string | null;
  purchaseDate?: Date | string | null;
  nextRenewalDate?: Date | string | null;
  serviceExpiresAt?: Date | string | null;
  subscriptionBills?: SubscriptionBillCostInput[];
};

export function subscriptionCycleDays(asset: SubscriptionCostInput) {
  switch (asset.billingCycle?.toUpperCase()) {
    case "MONTHLY": return 30;
    case "QUARTERLY": return 90;
    case "HALF_YEARLY": return 180;
    case "YEARLY": return 365;
    case "CUSTOM": return positiveDaysBetween(asset.purchaseDate, asset.serviceExpiresAt !== undefined ? asset.serviceExpiresAt : asset.nextRenewalDate);
    default: return null;
  }
}

export function selectLatestPaidServiceBill(bills: ReadonlyArray<SubscriptionBillCostInput>) {
  return [...bills]
    .filter((bill) => bill.status === "paid" && positiveDaysBetween(bill.periodStart, bill.periodEnd) !== null)
    .sort((a, b) => new Date(b.periodEnd!).getTime() - new Date(a.periodEnd!).getTime())[0] ?? null;
}

export function estimateSubscriptionCosts(asset: SubscriptionCostInput) {
  const cycle = asset.billingCycle?.toUpperCase();
  if (cycle === "ONE_TIME" || asset.subStatus?.toLowerCase() === "lifetime") {
    return { annual: null, monthly: null };
  }

  const latestBill = selectLatestPaidServiceBill(asset.subscriptionBills ?? []);
  const latestBillDays = latestBill ? positiveDaysBetween(latestBill.periodStart, latestBill.periodEnd) : null;
  if (latestBill && latestBillDays) {
    const annual = (latestBill.amount * 365) / latestBillDays;
    const roundedAnnual = Math.round(annual * 100) / 100;
    return {
      annual: roundedAnnual,
      monthly: Math.round((roundedAnnual / 12) * 100) / 100
    };
  }

  let annual: number | null = null;
  switch (cycle) {
    case "WEEKLY": annual = asset.price * 52; break;
    case "MONTHLY": annual = asset.price * 12; break;
    case "QUARTERLY": annual = asset.price * 4; break;
    case "HALF_YEARLY": annual = asset.price * 2; break;
    case "YEARLY": annual = asset.price; break;
    case "CUSTOM": {
      const cycleDays = subscriptionCycleDays(asset);
      annual = cycleDays ? (asset.price * 365) / cycleDays : null;
      break;
    }
  }

  if (annual === null) {
    return { annual: null, monthly: null };
  }

  const roundedAnnual = Math.round(annual * 100) / 100;
  return {
    annual: roundedAnnual,
    monthly: Math.round((roundedAnnual / 12) * 100) / 100
  };
}
