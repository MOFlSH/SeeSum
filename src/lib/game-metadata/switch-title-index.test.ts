import assert from "node:assert/strict";
import test from "node:test";
import {
  isBaseSwitchTitleId,
  normalizeSwitchTitle,
  prepareSwitchTitleEntries,
  rankSwitchTitleMatches,
  type SwitchTitleIndexEntry
} from "./switch-title-index";

const TOTK: SwitchTitleIndexEntry = {
  tid: "0100F2C0115B6000",
  names: ["The Legend of Zelda™: Tears of the Kingdom", "薩爾達傳說 王國之淚"],
  publisher: "Nintendo",
  releaseDate: "2023-05-12"
};
const MARIO_WONDER: SwitchTitleIndexEntry = {
  tid: "010015100B514000",
  names: ["Super Mario Bros.™ Wonder"],
  publisher: "Nintendo",
  releaseDate: "2023-10-20"
};
const MARIO_KART: SwitchTitleIndexEntry = {
  tid: "0100152000022000",
  names: ["Mario Kart™ 8 Deluxe", "马力欧卡丁车8 豪华版"],
  publisher: "Nintendo",
  releaseDate: "2017-04-28"
};
const ZELDA_BOTW: SwitchTitleIndexEntry = {
  tid: "01007EF00011E000",
  names: ["The Legend of Zelda™: Breath of the Wild"],
  publisher: "Nintendo",
  releaseDate: "2017-03-03"
};

const ENTRY = prepareSwitchTitleEntries([TOTK, MARIO_WONDER, MARIO_KART, ZELDA_BOTW]);

test("isBaseSwitchTitleId accepts only base application ids", () => {
  assert.equal(isBaseSwitchTitleId("0100F2C0115B6000"), true);
  assert.equal(isBaseSwitchTitleId("0100f2c0115b6000"), true);
  assert.equal(isBaseSwitchTitleId("0100F2C0115B6800"), false); // update
  assert.equal(isBaseSwitchTitleId("0100F2C0115B7000"), false); // DLC
  assert.equal(isBaseSwitchTitleId("0100F2C0115B60"), false);
  assert.equal(isBaseSwitchTitleId(""), false);
});

test("normalizeSwitchTitle strips marks and converts traditional Chinese", () => {
  assert.equal(normalizeSwitchTitle("The Legend of Zelda™: Tears of the Kingdom"), "thelegendofzeldatearsofthekingdom");
  assert.equal(normalizeSwitchTitle("薩爾達傳說 王國之淚"), "萨尔达传说王国之泪");
  assert.equal(normalizeSwitchTitle("马力欧卡丁车8 豪华版"), "马力欧卡丁车8豪华版");
});

test("rankSwitchTitleMatches finds English titles by exact and prefix", () => {
  const byExact = rankSwitchTitleMatches(ENTRY, "tears of the kingdom");
  assert.equal(byExact[0]?.tid, TOTK.tid);

  const byPrefix = rankSwitchTitleMatches(ENTRY, "mario");
  assert.ok(byPrefix.length >= 2);
  assert.deepEqual(
    new Set(byPrefix.map((match) => match.tid)),
    new Set([MARIO_WONDER.tid, MARIO_KART.tid])
  );
});

test("rankSwitchTitleMatches matches multi-word queries regardless of word order", () => {
  const results = rankSwitchTitleMatches(ENTRY, "mario wonder");
  assert.equal(results[0]?.tid, MARIO_WONDER.tid);
});

test("rankSwitchTitleMatches matches simplified Chinese against traditional names", () => {
  const results = rankSwitchTitleMatches(ENTRY, "萨尔达传说 王国之泪");
  assert.equal(results[0]?.tid, TOTK.tid);

  const simplified = rankSwitchTitleMatches(ENTRY, "马力欧卡丁车");
  assert.equal(simplified[0]?.tid, MARIO_KART.tid);
});

test("rankSwitchTitleMatches returns nothing for unrelated queries", () => {
  assert.deepEqual(rankSwitchTitleMatches(ENTRY, "final fantasy"), []);
  assert.deepEqual(rankSwitchTitleMatches(ENTRY, "z"), []);
});