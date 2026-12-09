import assert from "node:assert/strict";
import test from "node:test";
import { groupAssetsByCategory, sortAssets, type AssetSortKey } from "../src/lib/asset-sort";

const assets = [
  {
    id: "keyboard",
    name: "Keyboard",
    status: "SOLD",
    price: 600,
    soldPrice: 0,
    purchaseDate: "2026-01-10",
    soldDate: "2026-01-20",
    createdAt: "2026-01-12T10:00:00.000Z",
    category: { id: "desk", name: "桌面设备", sortOrder: 2 }
  },
  {
    id: "watch",
    name: "Watch",
    status: "SOLD",
    price: 2500,
    soldPrice: 1300,
    purchaseDate: "2025-06-20",
    soldDate: "2026-01-20",
    createdAt: "2026-01-14T10:00:00.000Z",
    category: { id: "wearable", name: "穿戴设备", sortOrder: 1 }
  },
  {
    id: "camera",
    name: "Camera",
    status: "SOLD",
    price: 4200,
    soldPrice: 0,
    purchaseDate: "2026-02-01",
    soldDate: "2026-02-10",
    createdAt: "2026-01-11T10:00:00.000Z",
    category: { id: "camera", name: "影像设备", sortOrder: 3 }
  },
  {
    id: "mouse",
    name: "Mouse",
    status: "ACTIVE",
    price: 200,
    purchaseDate: null,
    createdAt: "2026-01-13T10:00:00.000Z",
    category: null
  }
] as const;

test("sortAssets defaults to latest purchase and keeps undated assets last", () => {
  assert.deepEqual(sortAssets(assets).map((asset) => asset.id), ["camera", "keyboard", "watch", "mouse"]);
});

test("sortAssets supports added date, purchase date, price, and daily cost directions", () => {
  const cases: Array<[AssetSortKey, string[]]> = [
    ["created-desc", ["watch", "mouse", "keyboard", "camera"]],
    ["created-asc", ["camera", "keyboard", "mouse", "watch"]],
    ["purchase-asc", ["watch", "keyboard", "camera", "mouse"]],
    ["price-desc", ["camera", "watch", "keyboard", "mouse"]],
    ["price-asc", ["mouse", "keyboard", "watch", "camera"]],
    ["daily-desc", ["camera", "keyboard", "watch", "mouse"]],
    // 无法计算日均的 mouse 在升序和降序都排在有效值之后。
    ["daily-asc", ["watch", "keyboard", "camera", "mouse"]]
  ];

  for (const [sortKey, expected] of cases) {
    assert.deepEqual(sortAssets(assets, sortKey).map((asset) => asset.id), expected);
  }
});

test("groupAssetsByCategory orders groups by category sort order and keeps latest purchase inside each group", () => {
  const groups = groupAssetsByCategory(assets);

  assert.deepEqual(groups.map((group) => group.name), ["穿戴设备", "桌面设备", "影像设备", "未分类"]);
  assert.deepEqual(groups.map((group) => group.assets.map((asset) => asset.id)), [["watch"], ["keyboard"], ["camera"], ["mouse"]]);
});
