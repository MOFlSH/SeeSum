import assert from "node:assert/strict";
import test from "node:test";
import { parseGameListState, serializeGameListState, DEFAULT_GAME_LIST_STATE, hasNewGameIntent, removeNewGameIntent } from "./game-list-state";

test("parses view, filters, sort, and mode from URL", () => {
  const params = new URLSearchParams(
      "view=wishlist&search=zelda&platform=Switch&ownershipStatus=ACTIVE&playStatus=PLAYING" +
      "&acquisitionType=PURCHASED&mediaFormat=CARTRIDGE&store=Steam&genre=action" +
      "&ratingMin=7&ratingMax=9.5&sort=total_invested&mode=table&wishPriority=HIGH&wishPlatform=Switch"
  );
  const state = parseGameListState(params);
  assert.equal(state.view, "wishlist");
  assert.equal(state.search, "zelda");
  assert.equal(state.platform, "Switch");
  assert.equal(state.ownershipStatus, "ACTIVE");
  assert.equal(state.playStatus, "PLAYING");
  assert.equal(state.acquisitionType, "PURCHASED");
  assert.equal(state.mediaFormat, "CARTRIDGE");
  assert.equal(state.store, "Steam");
  assert.equal(state.genre, "action");
  assert.equal(state.ratingMin, "7");
  assert.equal(state.ratingMax, "9.5");
  assert.equal(state.sort, "total_invested");
  assert.equal(state.mode, "table");
  assert.equal(state.wishPriority, "HIGH");
  assert.equal(state.wishPlatform, "Switch");
});

test("invalid values fall back to library view, recent purchase sort, and grid mode", () => {
  const params = new URLSearchParams(
    "view=bogus&sort=weird&mode=whatever&ratingMin=abc&ratingMax=-1"
  );
  const state = parseGameListState(params);
  assert.equal(state.view, "library");
  assert.equal(state.sort, "recent_purchase");
  assert.equal(state.mode, "grid");
  assert.equal(state.ratingMin, "");
  assert.equal(state.ratingMax, "");
});

test("empty params produce defaults", () => {
  const state = parseGameListState(new URLSearchParams());
  assert.deepEqual(state, DEFAULT_GAME_LIST_STATE);
});

test("history and wishlist views are accepted", () => {
  assert.equal(parseGameListState(new URLSearchParams("view=history")).view, "history");
  assert.equal(parseGameListState(new URLSearchParams("view=wishlist")).view, "wishlist");
});

test("invalid enum filter values fall back to empty", () => {
  const params = new URLSearchParams(
    "ownershipStatus=NOPE&playStatus=SOLD&acquisitionType=WISH&mediaFormat=SubscriptionIncluded"
  );
  const state = parseGameListState(params);
  assert.equal(state.ownershipStatus, "");
  assert.equal(state.playStatus, "");
  assert.equal(state.acquisitionType, "");
  assert.equal(state.mediaFormat, "");
});

test("serialize round-trips a full state", () => {
  const state: ReturnType<typeof parseGameListState> = {
    view: "wishlist",
    search: "hollow",
    platform: "Steam",
    ownershipStatus: "ACTIVE",
    playStatus: "",
    acquisitionType: "GIFT",
    mediaFormat: "",
    store: "",
    genre: "",
    ratingMin: "",
    ratingMax: "",
    sort: "priority",
    mode: "grid",
    wishPriority: "HIGH",
    wishPlatform: "Switch"
  };
  const query = serializeGameListState(state);
  assert.ok(query.includes("view=wishlist"));
  assert.ok(query.includes("search=hollow"));
  assert.ok(query.includes("platform=Steam"));
  assert.ok(query.includes("acquisitionType=GIFT"));
  assert.ok(query.includes("wishPriority=HIGH"));
  assert.ok(query.includes("wishPlatform=Switch"));
  const reparsed = parseGameListState(new URLSearchParams(query));
  assert.equal(reparsed.view, "wishlist");
  assert.equal(reparsed.search, "hollow");
  assert.equal(reparsed.platform, "Steam");
  assert.equal(reparsed.acquisitionType, "GIFT");
  assert.equal(reparsed.wishPriority, "HIGH");
  assert.equal(reparsed.wishPlatform, "Switch");
});

test("new game intent can be consumed without dropping existing URL state", () => {
  const query = "new=1&view=wishlist&wishPlatform=Switch";
  assert.equal(hasNewGameIntent(query), true);
  assert.equal(removeNewGameIntent(query), "view=wishlist&wishPlatform=Switch");
  assert.equal(hasNewGameIntent(removeNewGameIntent(query)), false);
});
