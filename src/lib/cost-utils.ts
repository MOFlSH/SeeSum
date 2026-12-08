/** 列表使用数据库汇总，详情继续使用完整记录。 */
export type AssetCostTotals = { addOnsIncluded: number; maintenanceIncluded: number };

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
  costTotals?: AssetCostTotals;
  addOns?: { amount: number; includeInCost: boolean }[];
  maintenanceRecords?: { cost: number; includeInCost: boolean }[];
}) {
  const addOnCost = (input.addOns ?? []).filter((item) => item.includeInCost).reduce((sum, item) => sum + item.amount, 0);
  const maintenanceCost = (input.maintenanceRecords ?? []).filter((item) => item.includeInCost).reduce((sum, item) => sum + item.cost, 0);
  return input.price + (input.costTotals?.addOnsIncluded ?? addOnCost) + (input.costTotals?.maintenanceIncluded ?? maintenanceCost);
}

export type AssetCostBreakdownInput = {
  price: number;
  costTotals?: AssetCostTotals;
  status: string;
  soldPrice?: number | null;
  addOns?: { amount: number; includeInCost: boolean }[];
  maintenanceRecords?: { cost: number; includeInCost: boolean }[];
};

export type AssetCostBreakdown = {
  purchasePrice: number;
  addOnsIncluded: number;
  addOnsTotal: number;
  maintenanceIncluded: number;
  maintenanceTotal: number;
  totalInvested: number;
  recovery: number | null;
  realCost: number;
};

/**
 * 资产详情与聚合展示共用的成本组成，保持金额口径集中且可核对。
 * recovery 只在已卖出状态下返回数值，未卖出资产不会被渲染成“卖出价格 ¥0”。
 */
export function assetCostBreakdown(input: AssetCostBreakdownInput): AssetCostBreakdown {
  const addOns = input.addOns ?? [];
  const maintenanceRecords = input.maintenanceRecords ?? [];
  const addOnsIncluded = input.costTotals?.addOnsIncluded ?? addOns
    .filter((item) => item.includeInCost)
    .reduce((sum, item) => sum + item.amount, 0);
  const addOnsTotal = addOns.reduce((sum, item) => sum + item.amount, 0);
  const maintenanceIncluded = input.costTotals?.maintenanceIncluded ?? maintenanceRecords
    .filter((item) => item.includeInCost)
    .reduce((sum, item) => sum + item.cost, 0);
  const maintenanceTotal = maintenanceRecords.reduce((sum, item) => sum + item.cost, 0);
  const totalInvested = totalInvestedCost({
    price: input.price,
    costTotals: input.costTotals,
    addOns,
    maintenanceRecords
  });
  const recovery = input.status === "SOLD" ? input.soldPrice ?? 0 : null;

  return {
    purchasePrice: input.price,
    addOnsIncluded,
    addOnsTotal,
    maintenanceIncluded,
    maintenanceTotal,
    totalInvested,
    recovery,
    realCost: netCostAfterSale({
      totalCost: totalInvested,
      status: input.status,
      soldPrice: recovery
    })
  };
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
