import { dailyCost } from "@/lib/format";

export type AssetSortKey =
  | "created-desc"
  | "created-asc"
  | "purchase-desc"
  | "purchase-asc"
  | "price-desc"
  | "price-asc"
  | "daily-desc"
  | "daily-asc"
  | "category";

export const assetSortOptions: Array<{ value: AssetSortKey; label: string }> = [
  { value: "created-desc", label: "最新添加" },
  { value: "created-asc", label: "最早添加" },
  { value: "purchase-desc", label: "最新购买" },
  { value: "purchase-asc", label: "最早购买" },
  { value: "price-desc", label: "价格最高" },
  { value: "price-asc", label: "价格最低" },
  { value: "daily-desc", label: "日均最贵" },
  { value: "daily-asc", label: "日均最低" },
  { value: "category", label: "按分类聚合" }
];

type SortableAsset = {
  costTotals?: import("./cost-utils").AssetCostTotals;
  id: string;
  name: string;
  status: string;
  price: number;
  purchaseDate?: string | Date | null;
  createdAt: string | Date;
  soldDate?: string | Date | null;
  soldPrice?: number | null;
  retiredDate?: string | Date | null;
  lostDate?: string | Date | null;
  category?: {
    id: string;
    name: string;
    sortOrder?: number | null;
  } | null;
};

export type AssetCategoryGroup<T extends SortableAsset> = {
  id: string;
  name: string;
  assets: T[];
};

function timeValue(value?: string | Date | null, missingValue = Number.NEGATIVE_INFINITY) {
  if (!value) return missingValue;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? missingValue : time;
}

function compareText(a: string, b: string) {
  return a.localeCompare(b, "zh-CN");
}

function sortableDailyCost(asset: SortableAsset): number | null {
  const value = dailyCost(asset);
  return value !== null && Number.isFinite(value) ? value : null;
}

/** 无法计算日均的记录始终排在有效值之后，升序降序都一样。 */
function compareDailyCost(a: SortableAsset, b: SortableAsset, direction: 1 | -1) {
  const left = sortableDailyCost(a);
  const right = sortableDailyCost(b);
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return (left - right) * direction;
}

function compareBy<T extends SortableAsset>(a: T, b: T, sortKey: AssetSortKey) {
  switch (sortKey) {
    case "created-desc":
      return timeValue(b.createdAt) - timeValue(a.createdAt) || compareText(a.name, b.name);
    case "created-asc":
      return timeValue(a.createdAt, Number.POSITIVE_INFINITY) - timeValue(b.createdAt, Number.POSITIVE_INFINITY) || compareText(a.name, b.name);
    case "purchase-asc":
      return timeValue(a.purchaseDate, Number.POSITIVE_INFINITY) - timeValue(b.purchaseDate, Number.POSITIVE_INFINITY) || compareText(a.name, b.name);
    case "price-desc":
      return b.price - a.price || compareText(a.name, b.name);
    case "price-asc":
      return a.price - b.price || compareText(a.name, b.name);
    case "daily-desc":
      return compareDailyCost(a, b, -1) || compareText(a.name, b.name);
    case "daily-asc":
      return compareDailyCost(a, b, 1) || compareText(a.name, b.name);
    case "purchase-desc":
    case "category":
    default:
      return timeValue(b.purchaseDate) - timeValue(a.purchaseDate) || compareText(a.name, b.name);
  }
}

export function sortAssets<T extends SortableAsset>(assets: readonly T[], sortKey: AssetSortKey = "purchase-desc") {
  return [...assets].sort((a, b) => compareBy(a, b, sortKey) || a.id.localeCompare(b.id));
}

export function groupAssetsByCategory<T extends SortableAsset>(assets: readonly T[]) {
  const groups = new Map<string, AssetCategoryGroup<T> & { sortOrder: number }>();
  for (const asset of assets) {
    const id = asset.category?.id ?? "__uncategorized";
    const group = groups.get(id) ?? {
      id,
      name: asset.category?.name ?? "未分类",
      sortOrder: asset.category?.sortOrder ?? Number.POSITIVE_INFINITY,
      assets: []
    };
    group.assets.push(asset);
    groups.set(id, group);
  }

  return [...groups.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || compareText(a.name, b.name))
    .map(({ sortOrder, ...group }) => ({
      ...group,
      assets: sortAssets(group.assets, "purchase-desc")
    }));
}
