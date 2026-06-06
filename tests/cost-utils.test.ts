import assert from "node:assert/strict";
import test from "node:test";
import { dailyCost } from "../src/lib/format";
import { currentAssetAmount, netCostAfterSale, totalInvestedCost } from "../src/lib/cost-utils";

test("totalInvestedCost includes only add-ons and maintenance marked as cost", () => {
  const total = totalInvestedCost({
    price: 2000,
    addOns: [
      { amount: 300, includeInCost: true },
      { amount: 80, includeInCost: false }
    ],
    maintenanceRecords: [
      { cost: 200, includeInCost: true },
      { cost: 50, includeInCost: false }
    ]
  });

  assert.equal(total, 2500);
});

test("netCostAfterSale subtracts sale price from invested cost", () => {
  assert.equal(netCostAfterSale({ totalCost: 2500, status: "SOLD", soldPrice: 1200 }), 1300);
  assert.equal(netCostAfterSale({ totalCost: 2500, status: "ACTIVE", soldPrice: 1200 }), 2500);
});

test("dailyCost for sold assets uses net cost and sold holding period", () => {
  const value = dailyCost({
    price: 2000,
    totalCost: 2500,
    purchaseDate: new Date("2026-01-01"),
    status: "SOLD",
    soldDate: new Date("2026-01-10"),
    soldPrice: 1200
  });

  assert.equal(value, 130);
});

test("currentAssetAmount excludes sold and lost assets from current asset value", () => {
  assert.equal(currentAssetAmount({ status: "ACTIVE", price: 2000 }), 2000);
  assert.equal(currentAssetAmount({ status: "RETIRED", price: 1200 }), 1200);
  assert.equal(currentAssetAmount({ status: "SOLD", price: 2000, soldPrice: 900 }), 0);
  assert.equal(currentAssetAmount({ status: "LOST", price: 800 }), 0);
});
