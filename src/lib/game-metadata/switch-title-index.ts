/**
 * Switch 标题索引：按游戏名称自动识别 Title ID。
 *
 * nlib 只支持按 TID 查询，没有名称搜索，因此这里用它的上游 TitleDB
 * （blawar/titledb）在本地建立紧凑索引：
 *   - 数据源：美服英文 + 港服繁体中文 + 国行简体中文；
 *   - 只保留基础游戏（base）TID，过滤 update / DLC / Demo；
 *   - 合并同一 TID 在不同区域的名称，建立后缓存到 data/cache/switch-title-index.json；
 *   - 搜索只读本地索引，不再访问外网。
 *
 * 首次建立需要下载约 42 MB（压缩传输），之后 7 天内直接复用缓存。
 * 下载地址可通过 SWITCH_TITLE_DB_BASE 或 SWITCH_TITLE_DB_URLS 指向镜像。
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { getNlibBaseUrl } from "./providers/nlib";
import { TRADITIONAL_TO_SIMPLIFIED_PAIRS } from "./data/ts-characters";

export type SwitchTitleIndexEntry = {
  tid: string;
  /** 各区域名称（英文 / 繁体 / 简体），用于展示与匹配 */
  names: string[];
  publisher: string | null;
  releaseDate: string | null;
};

export type SwitchTitleRuntimeEntry = SwitchTitleIndexEntry & {
  /** names 对应的归一化匹配键 */
  keys: string[];
};

export type SwitchTitleMatch = {
  tid: string;
  name: string;
  names: string[];
  publisher: string | null;
  releaseDate: string | null;
  iconUrl: string;
  score: number;
};

export type SwitchTitleSearchResult = {
  ready: boolean;
  building: boolean;
  results: SwitchTitleMatch[];
};

export type SwitchTitleIndexStatus = {
  ready: boolean;
  building: boolean;
  builtAt: string | null;
  count: number;
  stale: boolean;
  estimatedDownloadBytes: number;
};

type TitledbRow = {
  id?: unknown;
  name?: unknown;
  publisher?: unknown;
  releaseDate?: unknown;
  isDemo?: unknown;
};

const CACHE_VERSION = 1;
const CACHE_DIR = path.join(process.cwd(), "data", "cache");
const CACHE_FILE = path.join(CACHE_DIR, "switch-title-index.json");
const INDEX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BUILD_TIMEOUT_MS = 5 * 60 * 1000;
const ESTIMATED_DOWNLOAD_BYTES = 42 * 1024 * 1024;
const DEFAULT_SOURCE_BASE = "https://raw.githubusercontent.com/blawar/titledb/master/";
const MAX_NAMES_PER_TITLE = 8;
const DEMO_NAME_RE = /demo|試玩|试玩|体验版|體驗版/i;
const CJK_RE = /[\u3400-\u9fff]/u;

let runtime: { builtAt: string; entries: SwitchTitleRuntimeEntry[] } | null = null;
let buildPromise: Promise<{ builtAt: string; entries: SwitchTitleRuntimeEntry[] }> | null = null;

// ===== 文本归一化 =====

const TRADITIONAL_TO_SIMPLIFIED = (() => {
  const map = new Map<string, string>();
  for (let i = 0; i + 1 < TRADITIONAL_TO_SIMPLIFIED_PAIRS.length; i += 2) {
    map.set(TRADITIONAL_TO_SIMPLIFIED_PAIRS[i], TRADITIONAL_TO_SIMPLIFIED_PAIRS[i + 1]);
  }
  return map;
})();

/** 繁体转简体，仅用于匹配，不改写任何展示文本。 */
export function toSimplifiedChinese(value: string): string {
  let output = "";
  for (const char of value) output += TRADITIONAL_TO_SIMPLIFIED.get(char) ?? char;
  return output;
}

/** 名称归一化：繁转简 + 小写 + 去掉标点、商标符号与空白。 */
export function normalizeSwitchTitle(value: string): string {
  return toSimplifiedChinese(value.toLocaleLowerCase()).replace(/[^\p{L}\p{N}]+/gu, "");
}

/** 按标点/空白切词，用于英文多词查询（如 "mario wonder"）。 */
export function tokenizeSwitchQuery(value: string): string[] {
  return value
    .split(/[^\p{L}\p{N}]+/u)
    .map(normalizeSwitchTitle)
    .filter((token) => token.length >= 2);
}

function cjkBigrams(normalized: string): Set<string> | null {
  const chars = [...normalized].filter((char) => CJK_RE.test(char));
  if (chars.length < 2) return null;
  const grams = new Set<string>();
  for (let i = 0; i < chars.length - 1; i += 1) grams.add(chars[i] + chars[i + 1]);
  return grams;
}

function bigramCoverage(key: string, queryGrams: Set<string>): number {
  if (queryGrams.size === 0) return 0;
  const chars = [...key].filter((char) => CJK_RE.test(char));
  if (chars.length < 2) return 0;
  let hits = 0;
  for (let i = 0; i < chars.length - 1; i += 1) {
    if (queryGrams.has(chars[i] + chars[i + 1])) hits += 1;
  }
  return hits / queryGrams.size;
}

// ===== TID 与数据源 =====

/** 基础游戏 TID：低位 12 bit 为 0，且 bit 12 为 0（update 为 +0x800，DLC 为 +0x1000）。 */
export function isBaseSwitchTitleId(tid: string): boolean {
  if (!/^[0-9A-F]{16}$/i.test(tid)) return false;
  const low = Number.parseInt(tid.slice(12), 16);
  return (low & 0xfff) === 0 && (low & 0x1000) === 0;
}

function formatReleaseDate(value: unknown): string | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (/^\d{8}$/.test(text)) {
    return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return null;
}

function resolveSources(): Array<{ url: string; label: string }> {
  const custom = process.env.SWITCH_TITLE_DB_URLS?.trim();
  if (custom) {
    return custom
      .split(",")
      .map((url) => url.trim())
      .filter(Boolean)
      .map((url) => ({ url, label: url }));
  }
  const base = (process.env.SWITCH_TITLE_DB_BASE?.trim() || DEFAULT_SOURCE_BASE).replace(/\/?$/, "/");
  return [
    { url: `${base}US.en.json`, label: "美服" },
    { url: `${base}HK.zh.json`, label: "港服" },
    { url: `${base}CN.zh.json`, label: "国行" }
  ];
}

// ===== 索引构建与读取 =====

export function prepareSwitchTitleEntries(entries: SwitchTitleIndexEntry[]): SwitchTitleRuntimeEntry[] {
  return entries.map((entry) => ({
    ...entry,
    keys: [...new Set(entry.names.map(normalizeSwitchTitle).filter(Boolean))]
  }));
}

async function loadRuntimeIndex(): Promise<{ builtAt: string; entries: SwitchTitleRuntimeEntry[] } | null> {
  if (runtime) return runtime;
  try {
    const raw = await readFile(CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw) as {
      version?: number;
      builtAt?: string;
      entries?: SwitchTitleIndexEntry[];
    };
    if (parsed.version !== CACHE_VERSION || !parsed.builtAt || !Array.isArray(parsed.entries)) {
      return null;
    }
    runtime = {
      builtAt: parsed.builtAt,
      entries: prepareSwitchTitleEntries(parsed.entries)
    };
    return runtime;
  } catch {
    return null;
  }
}

function statusOf(index: { builtAt: string; entries: SwitchTitleRuntimeEntry[] } | null): SwitchTitleIndexStatus {
  if (!index) {
    return {
      ready: false,
      building: Boolean(buildPromise),
      builtAt: null,
      count: 0,
      stale: false,
      estimatedDownloadBytes: ESTIMATED_DOWNLOAD_BYTES
    };
  }
  return {
    ready: true,
    building: Boolean(buildPromise),
    builtAt: index.builtAt,
    count: index.entries.length,
    stale: Date.now() - Date.parse(index.builtAt) > INDEX_TTL_MS,
    estimatedDownloadBytes: ESTIMATED_DOWNLOAD_BYTES
  };
}

export async function getSwitchTitleIndexStatus(): Promise<SwitchTitleIndexStatus> {
  return statusOf(await loadRuntimeIndex());
}

async function downloadTitledb(source: { url: string; label: string }): Promise<Record<string, TitledbRow>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BUILD_TIMEOUT_MS);
  try {
    const response = await fetch(source.url, { signal: controller.signal });
    if (!response.ok) throw new Error(`${source.label}数据下载失败（HTTP ${response.status}）`);
    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`${source.label}数据解析失败`);
    }
    if (!data || typeof data !== "object") throw new Error(`${source.label}数据格式异常`);
    return data as Record<string, TitledbRow>;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 下载并重建索引（已在进行中时复用同一个 Promise）。
 * 数据文件较大，逐个下载并立即抽取，避免同时持有多个完整对象。
 */
export async function buildSwitchTitleIndex(): Promise<SwitchTitleIndexStatus> {
  if (!buildPromise) {
    buildPromise = runBuild().finally(() => {
      buildPromise = null;
    });
  }
  const index = await buildPromise;
  return { ...statusOf(index), building: false };
}

async function runBuild(): Promise<{ builtAt: string; entries: SwitchTitleRuntimeEntry[] }> {
  const merged = new Map<string, { names: Set<string>; publisher: string | null; releaseDate: string | null }>();
  let succeeded = 0;
  let lastError: unknown = null;

  for (const source of resolveSources()) {
    let rows: Record<string, TitledbRow>;
    try {
      rows = await downloadTitledb(source);
    } catch (error) {
      lastError = error;
      // 美服是主索引，失败时整体失败；港服/国行只补充中文名，允许降级。
      if (source.label === "美服") throw error;
      continue;
    }
    succeeded += 1;
    for (const row of Object.values(rows)) {
      if (!row || row.isDemo === true) continue;
      const tid = typeof row.id === "string" ? row.id.trim().toUpperCase() : "";
      if (!isBaseSwitchTitleId(tid)) continue;
      const name = typeof row.name === "string" ? row.name.trim() : "";
      if (!name) continue;

      const existing = merged.get(tid) ?? { names: new Set<string>(), publisher: null, releaseDate: null };
      if (existing.names.size < MAX_NAMES_PER_TITLE) existing.names.add(name);
      if (!existing.publisher && typeof row.publisher === "string" && row.publisher.trim()) {
        existing.publisher = row.publisher.trim();
      }
      if (!existing.releaseDate) existing.releaseDate = formatReleaseDate(row.releaseDate);
      merged.set(tid, existing);
    }
  }

  if (succeeded === 0) {
    throw lastError instanceof Error ? lastError : new Error("标题索引数据源均不可用");
  }
  if (merged.size === 0) throw new Error("索引为空：数据源没有可用的基础游戏");

  const entries: SwitchTitleIndexEntry[] = [...merged.entries()].map(([tid, value]) => ({
    tid,
    names: [...value.names],
    publisher: value.publisher,
    releaseDate: value.releaseDate
  }));
  const builtAt = new Date().toISOString();

  await mkdir(CACHE_DIR, { recursive: true });
  const tempFile = `${CACHE_FILE}.tmp`;
  await writeFile(tempFile, JSON.stringify({ version: CACHE_VERSION, builtAt, entries }), "utf8");
  await rename(tempFile, CACHE_FILE);

  runtime = { builtAt, entries: prepareSwitchTitleEntries(entries) };
  return runtime;
}

// ===== 匹配与排序 =====

function pickDisplayName(entry: SwitchTitleRuntimeEntry, queryNorm: string, rawQuery: string): string {
  const lowerQuery = rawQuery.toLocaleLowerCase();
  const matching = entry.names.find((name) => name.toLocaleLowerCase().includes(lowerQuery));
  if (matching) return matching;
  const normalized = entry.names.find((name) => normalizeSwitchTitle(name).includes(queryNorm));
  if (normalized) return normalized;
  const latin = entry.names.find((name) => /[A-Za-z]/.test(name));
  return latin ?? entry.names[0] ?? entry.tid;
}

function scoreEntry(
  entry: SwitchTitleRuntimeEntry,
  queryNorm: string,
  tokens: string[],
  queryBigrams: Set<string> | null
): number {
  let best = 0;

  for (const key of entry.keys) {
    if (key === queryNorm) return 100;
    if (key.startsWith(queryNorm)) best = Math.max(best, 85);
    else if (key.includes(queryNorm)) best = Math.max(best, 72);

    if (tokens.length > 1) {
      const covered = tokens.filter((token) => key.includes(token)).length;
      if (covered === tokens.length) best = Math.max(best, 65);
      else if (covered >= 2) best = Math.max(best, 35 + covered * 4);
    }
  }

  if (queryBigrams && best < 70) {
    let ratio = 0;
    for (const key of entry.keys) ratio = Math.max(ratio, bigramCoverage(key, queryBigrams));
    if (ratio >= 0.55) best = Math.max(best, Math.round(40 + ratio * 35));
  }

  if (best > 0 && DEMO_NAME_RE.test(entry.names.join(" "))) best -= 20;
  return best;
}

export function rankSwitchTitleMatches(
  entries: SwitchTitleRuntimeEntry[],
  query: string,
  limit = 8
): SwitchTitleMatch[] {
  const rawQuery = query.trim();
  if (rawQuery.length < 2) return [];
  const queryNorm = normalizeSwitchTitle(rawQuery);
  if (!queryNorm) return [];
  const tokens = tokenizeSwitchQuery(rawQuery);
  const queryBigrams = cjkBigrams(queryNorm);

  const scored: Array<{ entry: SwitchTitleRuntimeEntry; score: number }> = [];
  for (const entry of entries) {
    const score = scoreEntry(entry, queryNorm, tokens, queryBigrams);
    if (score >= 30) scored.push({ entry, score });
  }

  scored.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    const leftDate = left.entry.releaseDate ?? "";
    const rightDate = right.entry.releaseDate ?? "";
    if (leftDate !== rightDate) return rightDate.localeCompare(leftDate);
    return pickDisplayName(left.entry, queryNorm, rawQuery).length - pickDisplayName(right.entry, queryNorm, rawQuery).length;
  });

  return scored.slice(0, limit).map(({ entry, score }) => ({
    tid: entry.tid,
    name: pickDisplayName(entry, queryNorm, rawQuery),
    names: entry.names,
    publisher: entry.publisher,
    releaseDate: entry.releaseDate,
    iconUrl: `${getNlibBaseUrl()}/nx/${entry.tid}/icon/256`,
    score
  }));
}

export async function searchSwitchTitles(query: string, limit = 8): Promise<SwitchTitleSearchResult> {
  const index = await loadRuntimeIndex();
  if (!index) {
    return { ready: false, building: Boolean(buildPromise), results: [] };
  }
  return {
    ready: true,
    building: Boolean(buildPromise),
    results: rankSwitchTitleMatches(index.entries, query, limit)
  };
}