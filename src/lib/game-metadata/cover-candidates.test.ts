import assert from "node:assert/strict";
import test from "node:test";
import { isLikelySameGame } from "./cover-candidates";

test("标题归一化后相等时视为同一款游戏", () => {
  assert.equal(
    isLikelySameGame("The Legend of Zelda: Ocarina of Time", "The Legend of Zelda - Ocarina of Time"),
    true
  );
  assert.equal(isLikelySameGame("塞尔达传说：时之笛", "塞尔达传说 时之笛"), true);
});

test("版本词差异在很短的范围内仍视为同一款游戏", () => {
  assert.equal(isLikelySameGame("塞尔达传说 时之笛", "塞尔达传说 时之笛 重制版"), true);
  assert.equal(isLikelySameGame("Resident Evil 4 Remastered", "Resident Evil 4"), true);
});

test("续作或同系列其它作品不视为同一款游戏", () => {
  assert.equal(isLikelySameGame("God of War", "God of War Ragnarök"), false);
  assert.equal(isLikelySameGame("Dark Souls", "Dark Souls II"), false);
  assert.equal(isLikelySameGame("Persona 5", "Persona 5 Royal"), false);
  assert.equal(isLikelySameGame("Grand Theft Auto V", "Grand Theft Auto"), false);
  assert.equal(isLikelySameGame("Hades", "Hades' Star"), false);
  assert.equal(isLikelySameGame("The Legend of Zelda: Ocarina of Time", "The Legend of Zelda: Ocarina of Time - Expansion Disk"), false);
  assert.equal(isLikelySameGame("塞尔达传说", "火焰纹章：万缕千丝"), false);
});

test("标题过短或为空时不做模糊匹配", () => {
  assert.equal(isLikelySameGame("", "塞尔达传说"), false);
  assert.equal(isLikelySameGame("AB", "ABCD"), false);
});