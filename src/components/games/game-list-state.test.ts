import assert from "node:assert/strict";
import test from "node:test";
import {
  parseGameListState,
  parseGameListPage,
  serializeGameListState,
  DEFAULT_GAME_LIST_STATE,
  hasNewGameIntent,
  removeNewGameIntent,
  withCategory,
  withPlatform
} from "./game-list-state";

test("parses view, filters, sort, and mode from URL", () => {
  const params = new URLSearchParams(
      "view=wishlist&category=pc&search=zelda&platform=Switch&ownershipStatus=ACTIVE&playStatus=PLAYING" +
      "&acquisitionType=PURCHASED&mediaFormat=CARTRIDGE&store=Steam&genre=action" +
      "&ratingMin=7&ratingMax=9.5&sort=total_invested&mode=table&wishPriority=HIGH&wishPlatform=Switch"
  );
  const state = parseGameListState(params);
  assert.equal(state.view, "wishlist");
  assert.equal(state.category, "pc");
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
    "view=bogus&category=switch&sort=weird&mode=whatever&ratingMin=abc&ratingMax=-1"
  );
  const state = parseGameListState(params);
  assert.equal(state.view, "library");
  assert.equal(state.category, "");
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
    category: "console",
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

test("category round-trips through the URL and defaults to all games", () => {
  const query = serializeGameListState({ ...DEFAULT_GAME_LIST_STATE, category: "console" });
  assert.ok(query.includes("category=console"));
  assert.equal(parseGameListState(new URLSearchParams(query)).category, "console");
  assert.equal(serializeGameListState(DEFAULT_GAME_LIST_STATE), "");
});

test("parseGameListPage keeps valid pages and ignores invalid values", () => {
  assert.equal(parseGameListPage(new URLSearchParams("page=3")), 3);
  assert.equal(parseGameListPage(new URLSearchParams("page=0")), 1);
  assert.equal(parseGameListPage(new URLSearchParams("page=abc")), 1);
  assert.equal(parseGameListPage(new URLSearchParams()), 1);
});

test("switching category clears incompatible platform and carrier filters", () => {
  const base = {
    ...DEFAULT_GAME_LIST_STATE,
    category: "console" as const,
    platform: "Switch",
    mediaFormat: "CARTRIDGE"
  };
  const toPc = withCategory(base, "pc");
  assert.equal(toPc.category, "pc");
  assert.equal(toPc.platform, "");
  assert.equal(toPc.mediaFormat, "");

  const toAll = withCategory(base, "");
  assert.equal(toAll.category, "");
  assert.equal(toAll.platform, "");

  const sameCategory = withCategory(base, "console");
  assert.equal(sameCategory.platform, "Switch");
  assert.equal(sameCategory.mediaFormat, "CARTRIDGE");
});

test("selecting a platform auto-selects its category; legacy platforms stay in all games", () => {
  const steam = withPlatform(DEFAULT_GAME_LIST_STATE, "Steam", "library");
  assert.equal(steam.category, "pc");
  assert.equal(steam.platform, "Steam");

  const ps5 = withPlatform(DEFAULT_GAME_LIST_STATE, "PS5", "library");
  assert.equal(ps5.category, "console");

  const gog = withPlatform(DEFAULT_GAME_LIST_STATE, "GOG", "library");
  assert.equal(gog.category, "pc");
  assert.equal(gog.platform, "GOG");

  const custom = withPlatform({ ...DEFAULT_GAME_LIST_STATE, category: "pc" }, "某平台", "library");
  assert.equal(custom.category, "");
  assert.equal(custom.platform, "某平台");

  const wish = withPlatform(DEFAULT_GAME_LIST_STATE, "Switch", "wishlist");
  assert.equal(wish.wishPlatform, "Switch");
  assert.equal(wish.category, "console");
  assert.equal(wish.platform, "");
});

test("category and platform changes clear stale cross-view platform filters", () => {
  const pcFromSwitchWish = withCategory(
    { ...DEFAULT_GAME_LIST_STATE, wishPlatform: "Switch" },
    "pc"
  );
  assert.equal(pcFromSwitchWish.wishPlatform, "");

  const librarySteam = withPlatform(
    { ...DEFAULT_GAME_LIST_STATE, category: "console", wishPlatform: "Switch" },
    "Steam",
    "library"
  );
  assert.equal(librarySteam.category, "pc");
  assert.equal(librarySteam.wishPlatform, "");

  const wishPs5 = withPlatform(
    { ...DEFAULT_GAME_LIST_STATE, category: "pc", platform: "Steam", mediaFormat: "DIGITAL" },
    "PS5",
    "wishlist"
  );
  assert.equal(wishPs5.category, "console");
  assert.equal(wishPs5.platform, "");
  assert.equal(wishPs5.mediaFormat, "");
});

test("other/unclassified collection keeps the all-games category and stays filterable", () => {
  const state = withPlatform(
    { ...DEFAULT_GAME_LIST_STATE, category: "pc", platform: "Steam" },
    "__other__",
    "library"
  );
  assert.equal(state.platform, "__other__");
  assert.equal(state.category, "", "其他集合不归入主机或 PC");
  assert.equal(serializeGameListState(state).includes("platform=__other__"), true);
  assert.equal(parseGameListState(new URLSearchParams(serializeGameListState(state))).platform, "__other__");
});
