import assert from "node:assert/strict";
import test from "node:test";
import { enrichImportSnapshot } from "./import-enrichment";
import type { ImportCandidateSnapshot } from "./import-service";
import type { NormalizedGameCandidate } from "../game-metadata/types";

/** indienova 搜索候选：只有标题、年份和封面 */
const searchSnapshot: ImportCandidateSnapshot = {
  source: "indienova",
  externalId: "fire-emblem-fortunes-weave",
  title: "火焰纹章：万缕千丝",
  originalTitle: "Fire Emblem: Fortune's Weave",
  releaseDate: "2026-01-01",
  developer: null,
  publisher: null,
  genres: null,
  coverUrl: "https://hive.indienova.com/ranch/gamedb/2025/11/cover/g-3350348-aEnT5w.jpg"
};

const details: NormalizedGameCandidate = {
  source: "indienova",
  externalId: "fire-emblem-fortunes-weave",
  title: "火焰纹章：万缕千丝",
  originalTitle: "Fire Emblem: Fortune's Weave",
  releaseDate: "2026-09-17",
  platforms: ["Switch"],
  genres: ["角色扮演", "模拟", "回合制", "战术"],
  developers: ["Intelligent Systems"],
  publishers: ["Nintendo"],
  coverUrl: "https://hive.indienova.com/ranch/gamedb/2025/11/cover/g-3350348-aEnT5w.jpg_gcover",
  description: "一位自称是「神威法王」的男性宣示「鞑古席翁大剑斗祭」就此开幕。",
  score: 0
};

test("详情补齐：搜索候选缺少的简介、精确发售日、厂商与类型会从详情带入", async () => {
  const enriched = await enrichImportSnapshot(searchSnapshot, async () => details);

  assert.equal(enriched.description, details.description);
  assert.equal(enriched.releaseDate, "2026-09-17", "年份占位日期应换成详情中的精确日期");
  assert.equal(enriched.developer, "Intelligent Systems");
  assert.equal(enriched.publisher, "Nintendo");
  assert.equal(enriched.genres, "角色扮演, 模拟, 回合制, 战术");
  assert.equal(enriched.coverUrl, searchSnapshot.coverUrl, "已有封面不被详情覆盖");
  assert.equal(enriched.title, searchSnapshot.title);
});

test("详情补齐：已有的精确日期与简介不会被覆盖", async () => {
  const enriched = await enrichImportSnapshot(
    {
      ...searchSnapshot,
      releaseDate: "2026-09-17",
      description: "本地已填简介",
      developer: "本地开发商"
    },
    async () => ({ ...details, releaseDate: "2026-10-01", description: "详情简介" })
  );

  assert.equal(enriched.releaseDate, "2026-09-17");
  assert.equal(enriched.description, "本地已填简介");
  assert.equal(enriched.developer, "本地开发商");
});

test("详情补齐：详情没有日期时保留搜索候选的年份占位", async () => {
  const enriched = await enrichImportSnapshot(searchSnapshot, async () => ({
    ...details,
    releaseDate: null
  }));

  assert.equal(enriched.releaseDate, "2026-01-01");
});

test("详情补齐：详情缺失或抓取失败时原样返回快照", async () => {
  const missing = await enrichImportSnapshot(searchSnapshot, async () => null);
  assert.deepEqual(missing, searchSnapshot);

  const failed = await enrichImportSnapshot(searchSnapshot, async () => {
    throw new Error("network down");
  });
  assert.deepEqual(failed, searchSnapshot);
});

test("详情补齐：externalId 与 source 原样传给详情抓取", async () => {
  let requested: { source: string; externalId: string } | null = null;
  await enrichImportSnapshot(searchSnapshot, async (source, externalId) => {
    requested = { source, externalId };
    return null;
  });

  assert.deepEqual(requested, {
    source: "indienova",
    externalId: "fire-emblem-fortunes-weave"
  });
});