"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { abortRequest, isAbortError } from "@/lib/request-abort";

type SwitchTitleMatch = {
  tid: string;
  name: string;
  names: string[];
  publisher: string | null;
  releaseDate: string | null;
  iconUrl: string;
  score?: number;
};

type IndexStatus = {
  ready: boolean;
  building: boolean;
  builtAt: string | null;
  count: number;
  stale: boolean;
  estimatedDownloadBytes: number;
};

const MIN_QUERY_LENGTH = 2;
const EMPTY_STATUS: IndexStatus = {
  ready: false,
  building: false,
  builtAt: null,
  count: 0,
  stale: false,
  estimatedDownloadBytes: 42 * 1024 * 1024
};

function toStatus(value: unknown): IndexStatus {
  const record = (value ?? {}) as Partial<IndexStatus>;
  return {
    ready: record.ready === true,
    building: record.building === true,
    builtAt: typeof record.builtAt === "string" ? record.builtAt : null,
    count: typeof record.count === "number" ? record.count : 0,
    stale: record.stale === true,
    estimatedDownloadBytes:
      typeof record.estimatedDownloadBytes === "number" ? record.estimatedDownloadBytes : EMPTY_STATUS.estimatedDownloadBytes
  };
}

async function fetchMatches(query: string, signal: AbortSignal): Promise<SwitchTitleMatch[]> {
  const response = await fetch(`/api/games/switch-titles?q=${encodeURIComponent(query)}`, { signal });
  const body = (await response.json().catch(() => null)) as
    | { results?: unknown; error?: unknown; ready?: boolean }
    | null;
  if (!response.ok) {
    throw new Error(typeof body?.error === "string" ? body.error : "搜索失败");
  }
  if (body?.ready === false) throw new Error("标题索引尚未建立");
  return Array.isArray(body?.results) ? (body.results as SwitchTitleMatch[]) : [];
}

/**
 * 按名称自动识别 Switch Title ID。
 * 首次使用需要建立本地标题索引（TitleDB，约 42 MB，缓存 7 天），之后搜索只读本地。
 */
export function SwitchTitleSearch({
  initialQueries = [],
  selectedTid = null,
  disabled = false,
  autoFocus = false,
  onPick
}: {
  /** 预填查询；第二项仅在首项无结果时尝试（例如中文标题 + 英文原名） */
  initialQueries?: string[];
  selectedTid?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
  onPick: (tid: string) => void;
}) {
  const initialQuery = initialQueries.map((query) => query.trim()).find((query) => query.length >= MIN_QUERY_LENGTH) ?? "";
  const fallbackQueries = initialQueries
    .map((query) => query.trim())
    .filter((query) => query.length >= MIN_QUERY_LENGTH && query !== initialQuery)
    .slice(0, 1);
  const fallbackKey = fallbackQueries.join("|");

  const [status, setStatus] = useState<IndexStatus | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<SwitchTitleMatch[]>([]);
  const [matchedBy, setMatchedBy] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/games/switch-titles")
      .then((response) => response.json())
      .then((body) => {
        if (!cancelled) setStatus(toStatus(body));
      })
      .catch(() => {
        if (!cancelled) setStatus(EMPTY_STATUS);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!status?.ready) return;
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setResults([]);
      setMatchedBy(null);
      setError("");
      return;
    }

    const controller = new AbortController();
    const current = ++requestId.current;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setError("");
      try {
        let rows = await fetchMatches(trimmed, controller.signal);
        let usedQuery = trimmed;
        if (rows.length === 0 && trimmed === initialQuery) {
          for (const fallback of fallbackQueries) {
            const extra = await fetchMatches(fallback, controller.signal);
            if (extra.length > 0) {
              rows = extra;
              usedQuery = fallback;
              break;
            }
          }
        }
        if (controller.signal.aborted || current !== requestId.current) return;
        setResults(rows);
        setMatchedBy(rows.length > 0 && usedQuery !== trimmed ? usedQuery : null);
      } catch (cause) {
        if (isAbortError(cause, controller.signal)) return;
        if (current !== requestId.current) return;
        setResults([]);
        setError(cause instanceof Error ? cause.message : "搜索失败，请稍后再试。");
      } finally {
        if (!controller.signal.aborted && current === requestId.current) setSearching(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      abortRequest(controller);
    };
  }, [query, status?.ready, initialQuery, fallbackKey]);

  async function rebuildIndex() {
    setBuilding(true);
    setError("");
    try {
      const response = await fetch("/api/games/switch-titles", { method: "POST" });
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
      if (!response.ok) {
        throw new Error(typeof body?.error === "string" ? body.error : "标题索引建立失败");
      }
      setStatus(toStatus(body));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "标题索引建立失败");
    } finally {
      setBuilding(false);
    }
  }

  const busy = building || searching;
  const showEmpty = status?.ready && !searching && query.trim().length >= MIN_QUERY_LENGTH && results.length === 0;

  return (
    <div className="switch-title-search">
      {!status || status.building ? (
        <p className="muted game-import-status">
          {status?.building ? "正在建立标题索引…" : "读取标题索引状态…"}
        </p>
      ) : !status.ready ? (
        <>
          <p className="muted game-import-status">
            按名称自动识别需要先建立本地标题索引：首次下载约{" "}
            {Math.round(status.estimatedDownloadBytes / 1024 / 1024)} MB，之后缓存 7 天。
          </p>
          <button className="btn secondary" type="button" disabled={building || disabled} onClick={() => void rebuildIndex()}>
            <Icon name="download-cloud-line" size="tag" />
            {building ? "建立中…" : "建立标题索引"}
          </button>
        </>
      ) : (
        <>
          <input
            className="input"
            value={query}
            disabled={disabled}
            data-dialog-autofocus={autoFocus ? true : undefined}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || results.length === 0) return;
              event.preventDefault();
              onPick(results[0].tid);
            }}
            placeholder="输入游戏名称，例如 Zelda / 马力欧"
            aria-label="按名称搜索 Switch 游戏"
            spellCheck={false}
          />
          {searching && <p className="muted game-import-status">搜索中…</p>}
          {matchedBy && <p className="muted game-import-status">首项无结果，已按「{matchedBy}」匹配。</p>}
          {results.length > 0 && (
            <div className="game-import-candidates">
              {results.map((match) => (
                <button
                  key={match.tid}
                  type="button"
                  disabled={disabled}
                  className={`game-import-candidate ${selectedTid === match.tid ? "active" : ""}`}
                  onClick={() => onPick(match.tid)}
                >
                  <div className="game-import-candidate-cover">
                    <img src={match.iconUrl} alt="" loading="lazy" />
                  </div>
                  <div className="game-import-candidate-copy">
                    <strong>{match.name}</strong>
                    <span>
                      {[match.releaseDate?.slice(0, 4), match.publisher, match.tid]
                        .filter((value): value is string => Boolean(value))
                        .join(" · ")}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
          {showEmpty && (
            <p className="muted game-import-status">没有匹配的 Switch 条目，可直接输入 Title ID。</p>
          )}
          <p className="muted game-import-status">
            已收录 {status.count.toLocaleString("zh-CN")} 款
            {status.builtAt ? ` · ${new Date(status.builtAt).toLocaleDateString("zh-CN")} 建立` : ""}
            {status.stale ? " · 索引已过期" : ""}
            {" · "}
            <button className="pill" type="button" disabled={busy || disabled} onClick={() => void rebuildIndex()}>
              {building ? "更新中…" : "更新索引"}
            </button>
          </p>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}