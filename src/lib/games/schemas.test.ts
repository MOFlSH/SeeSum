import assert from "node:assert/strict";
import test from "node:test";
import { OTHER_PLATFORM_FILTER } from "./platforms";
import {
  createAddOnSchema,
  createGameSchema,
  createOwnershipSchema,
  createWishSchema,
  isWishPriceCurrencyPairValid,
  ratingSchema,
  sellOwnershipSchema,
  updateGameSchema,
  updateOwnershipSchema,
  updateWishSchema,
  validateOwnershipAction
} from "./schemas";

test("rating accepts half points and rejects other fractions", () => {
  assert.equal(updateGameSchema.parse({ rating: 8.5 }).rating, 8.5);
  assert.equal(updateGameSchema.parse({ rating: 10 }).rating, 10);
  assert.equal(updateGameSchema.parse({ rating: 1 }).rating, 1);
  assert.throws(() => updateGameSchema.parse({ rating: 8.7 }));
  assert.throws(() => updateGameSchema.parse({ rating: 10.5 }));
  assert.throws(() => updateGameSchema.parse({ rating: 0.5 }));
});

test("rating schema accepts only the 1.0-10.0 range with 0.5 steps", () => {
  assert.equal(ratingSchema.parse(7.5), 7.5);
  assert.throws(() => ratingSchema.parse(0));
  assert.throws(() => ratingSchema.parse(10.5));
  assert.throws(() => ratingSchema.parse(8.3));
});

test("createGameSchema requires a title and defaults play status to BACKLOG", () => {
  assert.throws(() => createGameSchema.parse({}));
  const parsed = createGameSchema.parse({ title: "  Zelda  " });
  assert.equal(parsed.title, "Zelda");
  assert.equal(parsed.playStatus, "BACKLOG");
});

test("createGameSchema rejects unknown play status and accepts null rating", () => {
  assert.throws(() => createGameSchema.parse({ title: "X", playStatus: "WISHLIST" }));
  assert.equal(createGameSchema.parse({ title: "X", rating: null }).rating, null);
});

test("only purchased physical active ownership can be sold", () => {
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "PURCHASED", mediaFormat: "CARTRIDGE", ownershipStatus: "ACTIVE" },
      "sell"
    ),
    { ok: true }
  );
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "SUBSCRIPTION", mediaFormat: "DIGITAL", ownershipStatus: "ACTIVE" },
      "sell"
    ),
    { ok: false, code: "OWNERSHIP_NOT_SELLABLE" }
  );
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "GIFT", mediaFormat: "DISC", ownershipStatus: "ACTIVE" },
      "sell"
    ),
    { ok: false, code: "OWNERSHIP_NOT_SELLABLE" }
  );
});

test("borrowed ownership can only return and subscription ownership can only end access", () => {
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "BORROWED", mediaFormat: "DIGITAL", ownershipStatus: "ACTIVE" },
      "return"
    ),
    { ok: true }
  );
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "PURCHASED", mediaFormat: "CARTRIDGE", ownershipStatus: "ACTIVE" },
      "return"
    ),
    { ok: false, code: "OWNERSHIP_NOT_RETURNABLE" }
  );
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "SUBSCRIPTION", mediaFormat: "DIGITAL", ownershipStatus: "ACTIVE" },
      "end_access"
    ),
    { ok: true }
  );
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "BORROWED", mediaFormat: "DIGITAL", ownershipStatus: "ACTIVE" },
      "end_access"
    ),
    { ok: false, code: "OWNERSHIP_ACCESS_NOT_ENDABLE" }
  );
});

test("non-active ownership cannot be sold, returned, or end access", () => {
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "PURCHASED", mediaFormat: "CARTRIDGE", ownershipStatus: "SOLD" },
      "sell"
    ),
    { ok: false, code: "OWNERSHIP_NOT_ACTIVE" }
  );
  assert.deepEqual(
    validateOwnershipAction(
      { acquisitionType: "BORROWED", mediaFormat: "DIGITAL", ownershipStatus: "RETURNED" },
      "return"
    ),
    { ok: false, code: "OWNERSHIP_NOT_ACTIVE" }
  );
});

test("createOwnershipSchema requires paid CNY amount for purchased entries", () => {
  assert.throws(
    () =>
      createOwnershipSchema.parse({
        platform: "Switch",
        mediaFormat: "CARTRIDGE",
        acquisitionType: "PURCHASED"
      }),
    /人民币实际支付金额/
  );
  const parsed = createOwnershipSchema.parse({
    platform: "Switch",
    mediaFormat: "CARTRIDGE",
    acquisitionType: "PURCHASED",
    paidAmountCny: 320
  });
  assert.equal(parsed.paidAmountCny, 320);
});

test("createOwnershipSchema requires original amount and currency together", () => {
  assert.throws(() =>
    createOwnershipSchema.parse({
      platform: "Steam",
      mediaFormat: "DIGITAL",
      acquisitionType: "PURCHASED",
      paidAmountCny: 100,
      originalPrice: 12.99
    })
  );
  const parsed = createOwnershipSchema.parse({
    platform: "Steam",
    mediaFormat: "DIGITAL",
    acquisitionType: "PURCHASED",
    paidAmountCny: 91.2,
    originalPrice: 12.99,
    originalCurrency: "usd"
  });
  assert.equal(parsed.originalCurrency, "USD");
});

test("createOwnershipSchema accepts date inputs as string or Date", () => {
  const date = new Date("2026-08-01T00:00:00.000Z");
  const byDate = createOwnershipSchema.parse({
    platform: "Steam",
    mediaFormat: "DIGITAL",
    acquisitionType: "FREE_CLAIM",
    purchaseDate: date
  });
  assert.ok(byDate.purchaseDate instanceof Date);
  assert.equal((byDate.purchaseDate as Date).toISOString(), "2026-08-01T00:00:00.000Z");
  const byString = createOwnershipSchema.parse({
    platform: "Steam",
    mediaFormat: "DIGITAL",
    acquisitionType: "FREE_CLAIM",
    purchaseDate: "2026-08-01"
  });
  assert.equal(byString.purchaseDate, "2026-08-01");
});

test("updateOwnershipSchema accepts partial updates without re-requiring money", () => {
  const parsed = updateOwnershipSchema.parse({ mediaFormat: "DISC" });
  assert.equal(parsed.mediaFormat, "DISC");
});

test("sellOwnershipSchema validates currency pairs and non-negative amounts", () => {
  assert.throws(() =>
    sellOwnershipSchema.parse({ soldAmountCny: 250, soldOriginalPrice: 30 })
  );
  const parsed = sellOwnershipSchema.parse({
    soldAmountCny: 250,
    soldOriginalPrice: 30,
    soldOriginalCurrency: "usd",
    soldDate: "2026-09-01",
    soldChannel: "闲鱼"
  });
  assert.equal(parsed.soldAmountCny, 250);
  assert.throws(() => sellOwnershipSchema.parse({ soldAmountCny: -1 }));
});

test("createWishSchema validates target price currency pairs and priority enum", () => {
  assert.throws(() => createWishSchema.parse({ targetPrice: 199 }));
  assert.throws(() => createWishSchema.parse({ priority: "URGENT" }));
  const parsed = createWishSchema.parse({
    desiredPlatform: "Switch",
    priority: "HIGH",
    targetPrice: 299,
    targetCurrency: "CNY",
    notes: "蹲打折"
  });
  assert.equal(parsed.priority, "HIGH");
  assert.equal(parsed.targetCurrency, "CNY");
});

test("createAddOnSchema requires name and paid CNY amount", () => {
  assert.throws(() => createAddOnSchema.parse({}));
  assert.throws(() => createAddOnSchema.parse({ name: "季票", paidAmountCny: -1 }));
  const parsed = createAddOnSchema.parse({
    name: " 季票 ",
    type: "SeasonPass",
    paidAmountCny: 120,
    originalAmount: 19.99,
    originalCurrency: "usd",
    includeInCost: true
  });
  assert.equal(parsed.name, "季票");
  assert.equal(parsed.paidAmountCny, 120);
  assert.throws(() => createAddOnSchema.parse({ name: "DLC", paidAmountCny: 10, originalAmount: 5 }));
});

test("createOwnershipSchema rejects incompatible platform and carrier combinations", () => {
  assert.throws(
    () =>
      createOwnershipSchema.parse({
        platform: "Steam",
        mediaFormat: "DISC",
        acquisitionType: "FREE_CLAIM"
      }),
    /不兼容/
  );
  assert.throws(
    () =>
      createOwnershipSchema.parse({
        platform: "PS5",
        mediaFormat: "CARTRIDGE",
        acquisitionType: "FREE_CLAIM"
      }),
    /不兼容/
  );

  const valid = createOwnershipSchema.parse({
    platform: "Switch",
    mediaFormat: "CARTRIDGE",
    acquisitionType: "FREE_CLAIM"
  });
  assert.equal(valid.mediaFormat, "CARTRIDGE");
});

test("updateOwnershipSchema leaves final-combination checks to the service", () => {
  // 历史 Steam + DISC 记录只提交版本名时不能被 schema 拒绝。
  const parsed = updateOwnershipSchema.parse({ editionName: "标准版" });
  assert.equal(parsed.editionName, "标准版");
});

test("ownership and wish schemas reject the internal collection sentinel", () => {
  assert.throws(
    () =>
      createOwnershipSchema.parse({
        platform: OTHER_PLATFORM_FILTER,
        mediaFormat: "DIGITAL",
        acquisitionType: "FREE_CLAIM"
      }),
    /内部筛选标识/
  );
  assert.throws(
    () =>
      createWishSchema.parse({
        desiredPlatform: ` ${OTHER_PLATFORM_FILTER} `,
        priority: "MEDIUM"
      }),
    /内部筛选标识/
  );
  assert.throws(
    () => updateOwnershipSchema.parse({ platform: OTHER_PLATFORM_FILTER }),
    /内部筛选标识/
  );
});

test("updateWishSchema also rejects the internal sentinel when it is provided", () => {
  assert.throws(
    () => updateWishSchema.parse({ desiredPlatform: "__other__", priority: "HIGH" }),
    /内部筛选标识/
  );
  const partial = updateWishSchema.parse({ priority: "LOW" });
  assert.equal(partial.priority, "LOW");
  assert.equal(partial.desiredPlatform, undefined, "未提供的平台不会被默认值补写");
});

test("partial wish input validates fields only; final pair is checked after merging", () => {
  assert.doesNotThrow(() => updateWishSchema.parse({ targetPrice: 150 }));
  assert.doesNotThrow(() => updateWishSchema.parse({ targetPrice: null }));
  assert.doesNotThrow(() => updateWishSchema.parse({ targetCurrency: "USD" }));
  assert.throws(() => createWishSchema.parse({ targetPrice: 150 }), /同时填写/);
  assert.throws(() => createWishSchema.parse({ targetCurrency: "USD" }), /同时填写/);

  assert.ok(isWishPriceCurrencyPairValid(150, "CNY"));
  assert.ok(isWishPriceCurrencyPairValid(null, null));
  assert.ok(isWishPriceCurrencyPairValid(undefined, undefined));
  assert.ok(!isWishPriceCurrencyPairValid(150, null));
  assert.ok(!isWishPriceCurrencyPairValid(null, "CNY"));
});
