"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { GameMediaFormat, GameStatus } from "@/lib/types";
import type {
  GameMetadataSource,
  NormalizedGameCandidate,
  ProviderStatus
} from "@/lib/game-metadata/types";

type Props = {
  onClose: () => void;
  onSaved: () => void;
};

const PLATFORM_OPTIONS = [
  { value: "Steam", label: "Steam" },
  { value: "Switch", label: "Nintendo Switch" },
  { value: "PS5", label: "PlayStation 5" },
  { value: "PS4", label: "PlayStation 4" },
  { value: "Xbox", label: "Xbox" },
  { value: "Epic", label: "Epic Games" },
  { value: "GOG", label: "GOG" },
  { value: "AppStore", label: "App Store" },
  { value: "Other", label: "其他" }
];

const MEDIA_FORMAT_OPTIONS: { value: GameMediaFormat; label: string }[] = [
  { value: "Digital", label: "数字版" },
  { value: "Cartridge", label: "卡带" },
  { value: "Disc", label: "光盘" },
  { value: "SubscriptionIncluded", label: "订阅库" },
  { value: "Borrowed", label: "借用" },
  { value: "Gift", label: "礼物" }
];

const STATUS_OPTIONS: { value: GameStatus; label: string }[] = [
  { value: "WISHLIST", label: "想玩" },
  { value: "BACKLOG", label: "已拥有未开始" },
  { value: "PLAYING", label: "在玩" },
  { value: "FINISHED", label: "已通关" },
  { value: "COMPLETED", label: "全收集 / 白金" },
  { value: "PAUSED", label: "暂停" },
  { value: "DROPPED", label: "弃坑" },
  { value: "ARCHIVED", label: "归档" }
];

const REGION_OPTIONS = [
  { value: "", label: "不限区服" },
  { value: "CN", label: "国服 (CN)" },
  { value: "HK", label: "港服 (HK)" },
  { value: "JP", label: "日服 (JP)" },
  { value: "US", label: "美服 (US)" },
  { value: "EU", label: "欧服 (EU)" }
];

const CONSOLE_PLATFORMS = new Set(["Switch", "PS5", "PS4", "Xbox"]);
const PHYSICAL_MEDIA: GameMediaFormat[] = ["Cartridge", "Disc"];

const SOURCE_LABEL: Record<GameMetadataSource, string> = {
  indienova: "indienova",
  steam: "Steam",
  rawg: "RAWG",
  igdb: "IGDB",
  manual: "手动"
};

type DuplicateWarning = {
  strongMatch: boolean;
  weakMatches: Array<{ id: string; title: string; platform: string; mediaFormat: string }>;
};

function extractYear(dateStr?: string | null): string {
  if (!dateStr) return "";
  const match = /(\d{4})/.exec(dateStr);
  return match ? match[1] : "";
}

function platformLabel(source: GameMetadataSource, platforms: string[]): string {
  if (platforms.length > 0) return platforms.slice(0, 3).join(" / ");
  return SOURCE_LABEL[source];
}

/**
 * 游戏搜索导入抽屉
 * 参见 PRD 6.10 / 7.2 搜索导入流程：
 *   1. 输入游戏名 → 调用 /api/games/search
 *   2. 显示候选列表（封面、标题、年份、平台、数据源）
 *   3. 用户选择候选 → 进入购买信息表单
 *   4. 保存 → 调用 /api/games/import-candidate，处理重复检测
 */
export function GameSearchDrawer({ onClose, onSaved }: Props) {
  // 搜索状态
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<NormalizedGameCandidate[]>([]);
  const [searchErrors, setSearchErrors] = useState<string[]>([]);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [providersLoaded, setProvidersLoaded] = useState(false);

  // 选中的候选 + 表单状态
  const [selected, setSelected] = useState<NormalizedGameCandidate | null>(null);
  const [platform, setPlatform] = useState<string>("Steam");
  const [mediaFormat, setMediaFormat] = useState<GameMediaFormat>("Digital");
  const [status, setStatus] = useState<GameStatus>("BACKLOG");
  const [price, setPrice] = useState<number>(0);
  const [purchaseDate, setPurchaseDate] = useState<string>(todayDate());
  const [store, setStore] = useState<string>("");
  const [region, setRegion] = useState<string>("");
  const [purchaseChannel, setPurchaseChannel] = useState<string>("");
  const [orderNumber, setOrderNumber] = useState<string>("");

  // 保存状态
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<DuplicateWarning | null>(null);

  // 搜索请求 AbortController
  const searchAbortRef = useRef<AbortController | null>(null);

  // 加载 provider 状态
  useEffect(() => {
    let cancelled = false;
    fetch("/api/games/providers/status")
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list: ProviderStatus[] = data?.providers ?? [];
        setProviders(list);
        setProvidersLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setProvidersLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 搜索防抖
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  // 执行搜索
  useEffect(() => {
    if (debouncedQuery.length < 2) {
      setCandidates([]);
      setSearchErrors([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearching(true);
    setSearchErrors([]);

    (async () => {
      try {
        const params = new URLSearchParams({ q: debouncedQuery, limit: "20" });
        const res = await fetch(`/api/games/search?${params}`, { signal: controller.signal });
        const data = await res.json();
        if (controller.signal.aborted) return;
        setCandidates(data?.candidates ?? []);
        const errs: string[] = (data?.errors ?? []).map(
          (e: { source: string; type: string; message: string }) =>
            `${SOURCE_LABEL[e.source as GameMetadataSource] ?? e.source}: ${e.message}`
        );
        setSearchErrors(errs);
      } catch (err) {
        if (isAbortError(err, controller.signal)) return;
        setSearchErrors([err instanceof Error ? err.message : "搜索失败"]);
        setCandidates([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    })();

    return () => {
      abortRequest(controller);
    };
  }, [debouncedQuery]);

  // 主机平台自动切换载体
  useEffect(() => {
    if (CONSOLE_PLATFORMS.has(platform)) {
      if (!["Digital", "Cartridge", "Disc"].includes(mediaFormat)) {
        setMediaFormat("Digital");
      }
    }
  }, [platform, mediaFormat]);

  const isConsole = CONSOLE_PLATFORMS.has(platform);
  const isPhysical = PHYSICAL_MEDIA.includes(mediaFormat);
  const availableMediaFormats = isConsole
    ? MEDIA_FORMAT_OPTIONS.filter((opt) => ["Digital", "Cartridge", "Disc"].includes(opt.value))
    : MEDIA_FORMAT_OPTIONS;

  const enabledProviders = useMemo(
    () => providers.filter((p) => p.enabled).map((p) => p.source),
    [providers]
  );

  function handleSelectCandidate(candidate: NormalizedGameCandidate) {
    setSelected(candidate);
    setError(null);
    setDuplicate(null);
    // 根据候选平台/数据源预填默认平台
    if (candidate.source === "steam") {
      setPlatform("Steam");
      setMediaFormat("Digital");
    } else if (candidate.platforms?.length) {
      const matched = candidate.platforms.find((p) =>
        PLATFORM_OPTIONS.some((opt) => opt.value === p)
      );
      if (matched) {
        setPlatform(matched);
        if (CONSOLE_PLATFORMS.has(matched)) {
          setMediaFormat("Digital");
        }
      }
    }
  }

  function handleBackToSearch() {
    setSelected(null);
    setError(null);
    setDuplicate(null);
  }

  async function handleSave(skipDuplicateCheck = false) {
    if (!selected) return;

    // 校验主机平台必须明确载体
    if (isConsole && !["Digital", "Cartridge", "Disc"].includes(mediaFormat)) {
      setError(`${platform} 平台必须选择数字版、卡带或光盘`);
      return;
    }

    // 校验卖出状态
    if (status === "SOLD" && !isPhysical) {
      setError("只有卡带或光盘游戏可以卖出");
      return;
    }

    setSaving(true);
    setError(null);
    setDuplicate(null);

    try {
      const res = await fetch("/api/games/import-candidate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: selected.source,
          externalId: selected.externalId,
          candidateSnapshot: selected,
          userInput: {
            platform,
            mediaFormat,
            price: Number(price) || 0,
            purchaseDate: purchaseDate || null,
            store: store || null,
            region: region || null,
            status,
            purchaseChannel: purchaseChannel || null,
            orderNumber: orderNumber || null,
            currency: "CNY"
          },
          skipDuplicateCheck
        })
      });

      if (res.status === 409) {
        const data = await res.json().catch(() => null);
        setDuplicate({
          strongMatch: !!data?.strongMatch,
          weakMatches: data?.weakMatches ?? []
        });
        setSaving(false);
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "保存失败，请重试");
      }

      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label="搜索导入游戏">
      <div className="drawer-panel">
        <div className="drawer-header-sticky">
          <div>
            <div className="eyebrow">外部数据源</div>
            <h1>{selected ? "确认购买信息" : "搜索导入游戏"}</h1>
          </div>
          <div className="drawer-header-actions" style={{ display: "flex", gap: 12 }}>
            {selected && (
              <button className="btn secondary" onClick={handleBackToSearch} type="button" disabled={saving}>
                <Icon name="arrow-left" size="card" />返回搜索
              </button>
            )}
            <button className="btn secondary" onClick={onClose} type="button" disabled={saving}>
              取消
            </button>
            {selected && (
              <button className="btn" onClick={() => handleSave(false)} disabled={saving}>
                {saving ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Icon name="loader-4" className="seesum-spinner" />
                    保存中
                  </span>
                ) : "保存"}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="form-error-banner" style={{ margin: "0 24px 8px" }}>
            <Icon name="error-warning" />
            <span>{error}</span>
          </div>
        )}

        {/* 重复检测警告 */}
        {duplicate && (
          <div className="form-error-banner" style={{ margin: "0 24px 8px", background: "color-mix(in srgb, var(--warning, #b8860b) 12%, var(--surface))", borderColor: "rgba(184, 134, 11, 0.2)", color: "var(--warning, #8a6300)" }}>
            <Icon name="error-warning" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                {duplicate.strongMatch
                  ? "这个游戏可能已录入（同数据源同 externalId 已存在）"
                  : "这个游戏可能已录入（同标题同平台同载体已存在）"}
              </div>
              {duplicate.weakMatches.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>
                  {duplicate.weakMatches.map((m) => (
                    <li key={m.id}>
                      {m.title} - {m.platform} / {m.mediaFormat}
                    </li>
                  ))}
                </ul>
              )}
              <button
                className="btn secondary btn-compact"
                style={{ marginTop: 8 }}
                onClick={() => handleSave(true)}
                disabled={saving}
                type="button"
              >
                仍然保存
              </button>
            </div>
          </div>
        )}

        {!selected ? (
          <SearchStep
            query={query}
            setQuery={setQuery}
            searching={searching}
            candidates={candidates}
            searchErrors={searchErrors}
            providers={providers}
            providersLoaded={providersLoaded}
            enabledProviders={enabledProviders}
            onSelect={handleSelectCandidate}
          />
        ) : (
          <ConfirmStep
            candidate={selected}
            platform={platform}
            setPlatform={setPlatform}
            mediaFormat={mediaFormat}
            setMediaFormat={setMediaFormat}
            status={status}
            setStatus={setStatus}
            price={price}
            setPrice={setPrice}
            purchaseDate={purchaseDate}
            setPurchaseDate={setPurchaseDate}
            store={store}
            setStore={setStore}
            region={region}
            setRegion={setRegion}
            purchaseChannel={purchaseChannel}
            setPurchaseChannel={setPurchaseChannel}
            orderNumber={orderNumber}
            setOrderNumber={setOrderNumber}
            isConsole={isConsole}
            isPhysical={isPhysical}
            availableMediaFormats={availableMediaFormats}
          />
        )}
      </div>
    </div>
  );
}

// ============ 搜索步骤 ============
function SearchStep({
  query,
  setQuery,
  searching,
  candidates,
  searchErrors,
  providers,
  providersLoaded,
  enabledProviders,
  onSelect
}: {
  query: string;
  setQuery: (v: string) => void;
  searching: boolean;
  candidates: NormalizedGameCandidate[];
  searchErrors: string[];
  providers: ProviderStatus[];
  providersLoaded: boolean;
  enabledProviders: GameMetadataSource[];
  onSelect: (candidate: NormalizedGameCandidate) => void;
}) {
  return (
    <div className="game-search-step" style={{ padding: "0 24px 24px" }}>
      {/* 数据源状态 */}
      {providersLoaded && (
        <div className="game-search-providers" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          {providers.map((p) => (
            <span
              key={p.source}
              className={`pill ${p.enabled ? "green" : "gray"}`}
              title={p.reason ?? (p.enabled ? "已启用" : "未启用")}
              style={{ fontSize: 11 }}
            >
              {SOURCE_LABEL[p.source]}
              {!p.enabled && " · 未配置"}
            </span>
          ))}
        </div>
      )}

      {/* 搜索框 */}
      <div className="game-search-input-wrap" style={{ position: "relative", marginBottom: 16 }}>
        <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", display: "flex", alignItems: "center" }}>
          <Icon name="search" size="card" />
        </span>
        <input
          className="input"
          style={{ paddingLeft: 36 }}
          placeholder="输入游戏名称搜索（至少 2 个字符）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          aria-label="搜索游戏"
        />
        {searching && (
          <span style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", display: "flex", alignItems: "center" }}>
            <Icon name="loader-4" className="seesum-spinner" />
          </span>
        )}
      </div>

      {/* 错误提示 */}
      {searchErrors.length > 0 && (
        <div className="game-search-errors" style={{ marginBottom: 12, fontSize: 12, color: "var(--muted)" }}>
          {searchErrors.map((err, i) => (
            <div key={i}>{err}</div>
          ))}
        </div>
      )}

      {/* 结果列表 */}
      {candidates.length === 0 ? (
        <div className="card empty" style={{ padding: 24, textAlign: "center" }}>
          {query.trim().length < 2
            ? "输入游戏名称开始搜索，支持 Steam、RAWG、IGDB 等数据源。"
            : searching
              ? "正在搜索..."
              : "没有找到匹配的游戏，可以尝试更换关键词或使用「新增游戏」手动录入。"}
        </div>
      ) : (
        <div className="game-search-results" style={{ display: "grid", gap: 10 }}>
          {candidates.map((candidate) => (
            <button
              key={`${candidate.source}-${candidate.externalId}`}
              className="card game-search-result-item"
              style={{ display: "flex", gap: 12, padding: 12, cursor: "pointer", textAlign: "left", width: "100%", border: "1px solid var(--line)" }}
              onClick={() => onSelect(candidate)}
              type="button"
            >
              <div className="game-search-result-cover" style={{ width: 48, aspectRatio: "3 / 4", borderRadius: 6, overflow: "hidden", background: "var(--surface-muted)", flexShrink: 0 }}>
                {proxiedCoverUrl(candidate.coverUrl) ? (
                  <img src={proxiedCoverUrl(candidate.coverUrl) ?? undefined} alt={candidate.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
                ) : (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--weak)" }}>
                    <Icon name="gamepad" size={18} />
                  </div>
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <strong style={{ fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{candidate.title}</strong>
                  <span className="pill" style={{ fontSize: 10, padding: "2px 6px", flexShrink: 0 }}>{SOURCE_LABEL[candidate.source]}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {extractYear(candidate.releaseDate) && <span>{extractYear(candidate.releaseDate)}</span>}
                  <span>{platformLabel(candidate.source, candidate.platforms)}</span>
                  {candidate.developers?.length > 0 && <span>{candidate.developers.slice(0, 2).join(", ")}</span>}
                </div>
                {candidate.description && (
                  <div style={{ fontSize: 12, color: "var(--weak)", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {candidate.description}
                  </div>
                )}
              </div>
              <span style={{ alignSelf: "center", color: "var(--weak)", display: "flex", alignItems: "center" }}>
                <Icon name="arrow-right-s" size="card" />
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ============ 确认购买信息步骤 ============
function ConfirmStep({
  candidate,
  platform,
  setPlatform,
  mediaFormat,
  setMediaFormat,
  status,
  setStatus,
  price,
  setPrice,
  purchaseDate,
  setPurchaseDate,
  store,
  setStore,
  region,
  setRegion,
  purchaseChannel,
  setPurchaseChannel,
  orderNumber,
  setOrderNumber,
  isConsole,
  isPhysical,
  availableMediaFormats
}: {
  candidate: NormalizedGameCandidate;
  platform: string;
  setPlatform: (v: string) => void;
  mediaFormat: GameMediaFormat;
  setMediaFormat: (v: GameMediaFormat) => void;
  status: GameStatus;
  setStatus: (v: GameStatus) => void;
  price: number;
  setPrice: (v: number) => void;
  purchaseDate: string;
  setPurchaseDate: (v: string) => void;
  store: string;
  setStore: (v: string) => void;
  region: string;
  setRegion: (v: string) => void;
  purchaseChannel: string;
  setPurchaseChannel: (v: string) => void;
  orderNumber: string;
  setOrderNumber: (v: string) => void;
  isConsole: boolean;
  isPhysical: boolean;
  availableMediaFormats: { value: GameMediaFormat; label: string }[];
}) {
  return (
    <div className="game-confirm-step" style={{ padding: "0 24px 24px" }}>
      {/* 候选预览 */}
      <div className="form-section" style={{ display: "flex", gap: 14, padding: 16, marginBottom: 16, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14 }}>
        <div style={{ width: 72, aspectRatio: "3 / 4", borderRadius: 8, overflow: "hidden", background: "var(--surface-muted)", flexShrink: 0 }}>
          {proxiedCoverUrl(candidate.coverUrl) ? (
            <img src={proxiedCoverUrl(candidate.coverUrl) ?? undefined} alt={candidate.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--weak)" }}>
              <Icon name="gamepad" size={24} />
            </div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <strong style={{ fontSize: 15 }}>{candidate.title}</strong>
            <span className="pill" style={{ fontSize: 10, padding: "2px 6px" }}>{SOURCE_LABEL[candidate.source]}</span>
          </div>
          {candidate.originalTitle && candidate.originalTitle !== candidate.title && (
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>{candidate.originalTitle}</div>
          )}
          <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", gap: 8, flexWrap: "wrap" }}>
            {extractYear(candidate.releaseDate) && <span>{extractYear(candidate.releaseDate)}</span>}
            {candidate.platforms?.length > 0 && <span>{candidate.platforms.slice(0, 3).join(" / ")}</span>}
            {candidate.developers?.length > 0 && <span>{candidate.developers.slice(0, 2).join(", ")}</span>}
          </div>
          {candidate.genres?.length > 0 && (
            <div style={{ marginTop: 6, display: "flex", gap: 4, flexWrap: "wrap" }}>
              {candidate.genres.slice(0, 4).map((g) => (
                <span key={g} className="pill green" style={{ fontSize: 10, padding: "2px 6px" }}>{g}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 平台与载体 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="gamepad" size="card" />
          平台与载体
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>平台</label>
            <CustomSelect
              value={platform}
              onChange={setPlatform}
              options={PLATFORM_OPTIONS}
              className="full-width"
            />
          </div>
          <div className="field">
            <label>载体形态</label>
            <CustomSelect
              value={mediaFormat}
              onChange={(val) => setMediaFormat(val as GameMediaFormat)}
              options={availableMediaFormats}
              className="full-width"
            />
            {isConsole && (
              <span className="field-hint">{platform} 平台必须选择数字版、卡带或光盘</span>
            )}
          </div>
          <div className="field">
            <label>购买商店</label>
            <input
              className="input"
              value={store}
              onChange={(e) => setStore(e.target.value)}
              placeholder="例如 Steam、Nintendo eShop、PlayStation Store"
            />
          </div>
          <div className="field">
            <label>区服</label>
            <CustomSelect
              value={region}
              onChange={setRegion}
              options={REGION_OPTIONS}
              className="full-width"
            />
          </div>
        </div>
      </div>

      {/* 购买信息 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="wallet" size="card" />
          购买信息
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>本体购买价 (CNY)</label>
            <input
              className="input"
              type="number"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label>购买日期</label>
            <DatePicker
              label=""
              name="purchaseDate"
              value={purchaseDate}
              onChange={setPurchaseDate}
            />
          </div>
          <div className="field">
            <label>购买渠道</label>
            <input
              className="input"
              value={purchaseChannel}
              onChange={(e) => setPurchaseChannel(e.target.value)}
              placeholder="例如 淘宝、京东、二手"
            />
          </div>
          <div className="field">
            <label>订单号</label>
            <input
              className="input"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* 游戏状态 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="play-circle" size="card" />
          游戏状态
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>初始状态</label>
            <CustomSelect
              value={status}
              onChange={(val) => setStatus(val as GameStatus)}
              options={STATUS_OPTIONS}
              className="full-width"
            />
            {status === "SOLD" && !isPhysical && (
              <span className="field-hint" style={{ color: "var(--danger)" }}>只有卡带或光盘游戏可以卖出</span>
            )}
          </div>
        </div>
      </div>

      {/* 元数据预览（只读） */}
      {(candidate.description || candidate.developers?.length || candidate.publishers?.length) && (
        <div className="form-section">
          <h3 className="section-title">
            <Icon name="information" size="card" />
            元数据预览（自动填入）
          </h3>
          <div className="form-grid">
            {candidate.developers?.length > 0 && (
              <div className="field">
                <label>开发商</label>
                <input className="input" value={candidate.developers.join(", ")} readOnly style={{ color: "var(--muted)" }} />
              </div>
            )}
            {candidate.publishers?.length > 0 && (
              <div className="field">
                <label>发行商</label>
                <input className="input" value={candidate.publishers.join(", ")} readOnly style={{ color: "var(--muted)" }} />
              </div>
            )}
            {candidate.releaseDate && (
              <div className="field">
                <label>发售日期</label>
                <input className="input" value={candidate.releaseDate} readOnly style={{ color: "var(--muted)" }} />
              </div>
            )}
            {candidate.genres?.length > 0 && (
              <div className="field">
                <label>类型</label>
                <input className="input" value={candidate.genres.join(", ")} readOnly style={{ color: "var(--muted)" }} />
              </div>
            )}
            {candidate.description && (
              <div className="field full">
                <label>简介</label>
                <textarea className="textarea" value={candidate.description} readOnly style={{ color: "var(--muted)", minHeight: 60 }} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
