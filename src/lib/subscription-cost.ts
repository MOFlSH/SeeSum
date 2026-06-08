type SubscriptionCostInput = {
  price: number;
  billingCycle?: string | null;
  purchaseDate?: Date | string | null;
  nextRenewalDate?: Date | string | null;
  subscriptionBills?: Array<{
    amount: number;
    status?: string | null;
    periodStart?: Date | string | null;
    periodEnd?: Date | string | null;
  }>;
};

function daysBetweenDates(start?: Date | string | null, end?: Date | string | null) {
  if (!start || !end) return null;
  const from = new Date(start);
  const to = new Date(end);
  from.setHours(0, 0, 0, 0);
  to.setHours(0, 0, 0, 0);
  const days = Math.ceil((to.getTime() - from.getTime()) / 86400000);
  return days > 0 ? days : null;
}

export function subscriptionCycleDays(asset: SubscriptionCostInput) {
  switch (asset.billingCycle) {
    case "MONTHLY": return 30;
    case "QUARTERLY": return 90;
    case "HALF_YEARLY": return 180;
    case "YEARLY": return 365;
    case "CUSTOM": return daysBetweenDates(asset.purchaseDate, asset.nextRenewalDate);
    default: return null;
  }
}

function latestPaidServiceBill(asset: SubscriptionCostInput) {
  return [...(asset.subscriptionBills ?? [])]
    .filter((bill) => bill.status === "paid" && bill.periodStart && bill.periodEnd)
    .sort((a, b) => new Date(b.periodEnd!).getTime() - new Date(a.periodEnd!).getTime())[0] ?? null;
}

export function estimateSubscriptionCosts(asset: SubscriptionCostInput) {
  if (asset.billingCycle === "ONE_TIME") {
    return { annual: null, monthly: null };
  }

  const latestBill = latestPaidServiceBill(asset);
  const latestBillDays = latestBill ? daysBetweenDates(latestBill.periodStart, latestBill.periodEnd) : null;
  if (latestBill && latestBillDays) {
    const annual = (latestBill.amount * 365) / latestBillDays;
    const roundedAnnual = Math.round(annual * 100) / 100;
    return {
      annual: roundedAnnual,
      monthly: Math.round((roundedAnnual / 12) * 100) / 100
    };
  }

  let annual: number | null = null;
  switch (asset.billingCycle) {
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
