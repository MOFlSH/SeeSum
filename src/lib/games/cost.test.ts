import assert from "node:assert/strict";
import test from "node:test";
import { duplicatePurchaseCost, gameCost, median, ownershipCost, type OwnershipCostInput } from "./cost";

function ownership(overrides: Partial<OwnershipCostInput> = {}): OwnershipCostInput {
  return {
    acquisitionType: "PURCHASED",
    ownershipStatus: "ACTIVE",
    paidAmountCny: 0,
    soldAmountCny: null,
    purchaseDate: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    addOns: [],
    ...overrides
  };
}

test("ownershipCost sums base price and included add-ons only", () => {
  const result = ownershipCost(
    ownership({
      paidAmountCny: 300,
      addOns: [
        { paidAmountCny: 50, includeInCost: true },
        { paidAmountCny: 80, includeInCost: false },
        { paidAmountCny: 30, includeInCost: true, deletedAt: new Date("2026-01-02T00:00:00.000Z") }
      ]
    })
  );
  assert.deepEqual(result, { invested: 350, recovered: 0, realCost: 350, addOnInvested: 50 });
});

test("ownershipCost recovers sale amount only when sold", () => {
  const result = ownershipCost(
    ownership({
      paidAmountCny: 300,
      ownershipStatus: "SOLD",
      soldAmountCny: 250
    })
  );
  assert.deepEqual(result, { invested: 300, recovered: 250, realCost: 50, addOnInvested: 0 });
});

test("ownershipCost allows negative real cost when sale exceeds investment", () => {
  const result = ownershipCost(
    ownership({
      paidAmountCny: 100,
      ownershipStatus: "SOLD",
      soldAmountCny: 150
    })
  );
  assert.equal(result.realCost, -50);
});

test("ownershipCost rounds to two decimals", () => {
  const result = ownershipCost(ownership({ paidAmountCny: 100.005, addOns: [{ paidAmountCny: 33.335, includeInCost: true }] }));
  assert.equal(result.invested, 133.34);
});

test("gameCost aggregates all non-deleted ownerships", () => {
  const result = gameCost([
    ownership({ paidAmountCny: 300, ownershipStatus: "ACTIVE" }),
    ownership({ paidAmountCny: 200, ownershipStatus: "SOLD", soldAmountCny: 150 }),
    ownership({ paidAmountCny: 999, deletedAt: new Date("2026-01-02T00:00:00.000Z") })
  ]);
  assert.deepEqual(result, { invested: 500, recovered: 150, realCost: 350 });
});

test("median returns null for empty input and handles odd and even counts", () => {
  assert.equal(median([]), null);
  assert.equal(median([5]), 5);
  assert.equal(median([1, 3, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([100.111, 200.222]), 150.17);
});

test("duplicatePurchaseCost keeps the earliest purchased version and sums the rest", () => {
  const result = duplicatePurchaseCost([
    ownership({ paidAmountCny: 300, purchaseDate: "2024-01-01", createdAt: "2024-01-01T00:00:00.000Z" }),
    ownership({ paidAmountCny: 250, purchaseDate: "2025-01-01", createdAt: "2025-01-01T00:00:00.000Z" }),
    ownership({ paidAmountCny: 199, purchaseDate: "2023-01-01", createdAt: "2023-01-01T00:00:00.000Z" })
  ]);
  assert.equal(result, 550);
});

test("duplicatePurchaseCost ignores non-purchased and deleted records", () => {
  const result = duplicatePurchaseCost([
    ownership({ paidAmountCny: 100, purchaseDate: "2024-01-01", createdAt: "2024-01-01T00:00:00.000Z" }),
    ownership({ paidAmountCny: 200, acquisitionType: "GIFT", purchaseDate: "2025-01-01", createdAt: "2025-01-01T00:00:00.000Z" }),
    ownership({ paidAmountCny: 300, purchaseDate: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", deletedAt: new Date("2026-02-01T00:00:00.000Z") })
  ]);
  assert.equal(result, 0);
});
