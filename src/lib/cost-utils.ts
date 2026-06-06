export type IncludeInCostInput = {
  includeInCost?: boolean | null;
  included?: boolean | null;
  cost?: number | string | null;
  amount?: number | string | null;
};

export function resolveIncludeInCost(item: IncludeInCostInput) {
  if (typeof item.includeInCost === "boolean") return item.includeInCost;
  if (typeof item.included === "boolean") return item.included;
  return Number(item.cost ?? item.amount ?? 0) > 0;
}

export function syncAddOnIncludeFlags(includeInCost: boolean) {
  return { includeInCost, included: includeInCost };
}

export function totalInvestedCost(input: {
  price: number;
  addOns?: { amount: number; includeInCost: boolean }[];
  maintenanceRecords?: { cost: number; includeInCost: boolean }[];
}) {
  const addOnCost = (input.addOns ?? []).filter((item) => item.includeInCost).reduce((sum, item) => sum + item.amount, 0);
  const maintenanceCost = (input.maintenanceRecords ?? []).filter((item) => item.includeInCost).reduce((sum, item) => sum + item.cost, 0);
  return input.price + addOnCost + maintenanceCost;
}

export function netCostAfterSale(input: {
  totalCost: number;
  status: string;
  soldPrice?: number | null;
}) {
  if (input.status !== "SOLD") return input.totalCost;
  return input.totalCost - (input.soldPrice ?? 0);
}

export function currentAssetAmount(input: {
  status: string;
  price: number;
  soldPrice?: number | null;
}) {
  if (input.status === "SOLD" || input.status === "LOST") return 0;
  return input.price;
}
