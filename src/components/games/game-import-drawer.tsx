"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { useEffect, useMemo, useState } from "react";
import { DatePicker, todayDate } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { gameAcquisitionTypeLabel, gameMediaFormatV2Label } from "@/lib/format";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { NormalizedGameCandidate } from "@/lib/game-metadata/types";
import type { SteamImportPreview, SteamPreviewRow } from "@/lib/games/steam-import";

const MEDIA_OPTIONS = ["DIGITAL", "CARTRIDGE", "DISC"].map((v) => ({
  value: v,
  label: gameMediaFormatV2Label[v] ?? v
}));
const ACQUISITION_OPTIONS = ["PURCHASED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION", "BORROWED"].map((v) => ({
  value: v,
  label: gameAcquisitionTypeLabel[v] ?? v
}));
const PLATFORM_OPTIONS = ["Steam", "Switch", "PS5", "PS4", "Xbox", "Epic", "GOG", "AppStore", "Other"].map(
  (v) => ({ value: v, label: v })
);
const PRIORITY_OPTIONS = [
  { value: "HIGH", label: "高" },
  { value: "MEDIUM", label: "中" },
  { value: "LOW", label: "低" }
];
const SOURCE_LABEL: Record<string, string> = {
  indienova: "indienova",
  steam: "Steam",
  rawg: "RAWG",
  igdb: "IGDB",
  manual: "手动"
};

const STEAM_CLASS_LABEL: Record<SteamPreviewRow["klass"], string> = {
  NEW_GAME: "新档案",
  ADD_OWNERSHIP: "追加版本",
  POSSIBLE_DUPLICATE: "疑似重复",
  EXACT_OWNERSHIP_EXISTS: "已存在"
};

type Destination = "ownership" | "wishlist";
type Mode = "search" | "steam";
type DuplicateDecision =
  | { action: "create_separate" }
  | { action: "use_existing"; targetGameId: string };

function platformLabel(source: string, platforms: string[]): string {
  if (platforms.length > 0) return platforms.slice(0, 3).join(" / ");
  return SOURCE_LABEL[source] ?? source;
}

export function GameImportDrawer({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const [mode, setMode] = useState<Mode>("search");

  // ===== 搜索导入 =====
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<NormalizedGameCandidate[]>([]);
  const [searchErrors, setSearchErrors] = useState<string[]>([]);

  const [selected, setSelected] = useState<NormalizedGameCandidate | null>(null);
  const [destination, setDestination] = useState<Destination>("ownership");
  const [platform, setPlatform] = useState("Steam");
  const [mediaFormat, setMediaFormat] = useState("DIGITAL");
  const [acquisitionType, setAcquisitionType] = useState("PURCHASED");
  const [paidAmountCny, setPaidAmountCny] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayDate());
  const [store, setStore] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const [targetPrice, setTargetPrice] = useState("");
  const [targetCurrency, setTargetCurrency] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicateMatches, setDuplicateMatches] = useState<Array<{ gameId: string; title: string }>>([]);
  const [saving, setSaving] = useState(false);

  // ===== Steam 库导入 =====
  const [steamId, setSteamId] = useState("");
  const [steamLoading, setSteamLoading] = useState(false);
  const [steamError, setSteamError] = useState("");
  const [steamPreview, setSteamPreview] = useState<SteamImportPreview | null>(null);
  const [steamSelected, setSteamSelected] = useState<Set<number>>(new Set());
  const [steamMessage, setSteamMessage] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 260);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!debouncedQuery.trim()) {
      setCandidates([]);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    async function search() {
      try {
        const res = await fetch(`/api/games/search?q=${encodeURIComponent(debouncedQuery)}`, {
          signal: controller.signal
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        setCandidates(Array.isArray(data.candidates) ? data.candidates : []);
        setSearchErrors(Array.isArray(data.errors) ? data.errors : []);
      } catch (error) {
        if (isAbortError(error, controller.signal)) return;
        setSearchErrors(["搜索失败，请稍后再试。"]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }
    void search();
    return () => abortRequest(controller);
  }, [debouncedQuery]);

  /** Steam 预览：只读，不写库 */
  async function loadSteamPreview() {
    setSteamLoading(true);
    setSteamError("");
    setSteamMessage("");
    try {
      const res = await fetch("/api/games/import/steam-owned", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ steamId: steamId.trim() || undefined })
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setSteamError(body?.error ?? "Steam 预览失败，请稍后再试。");
        return;
      }
      setSteamMessage(body?.message ?? "");
      const preview: SteamImportPreview | null = body?.preview ?? null;
      setSteamPreview(preview);
      if (preview) {
        // 默认勾选可直接导入的行（新档案 / 追加版本）
        setSteamSelected(
          new Set(
            preview.rows.filter((row) => row.klass === "NEW_GAME" || row.klass === "ADD_OWNERSHIP").map((row) => row.appid)
          )
        );
      }
    } catch {
      setSteamError("Steam 预览请求失败，请稍后再试。");
    } finally {
      setSteamLoading(false);
    }
  }

  function toggleSteamRow(appid: number) {
    setSteamSelected((current) => {
      const next = new Set(current);
      if (next.has(appid)) next.delete(appid);
      else next.add(appid);
      return next;
    });
  }

  /** Steam 应用：单事务写入选中的行 */
  async function applySteam() {
    if (!steamPreview) return;
    const selectedRows = steamPreview.rows
      .filter((row) => steamSelected.has(row.appid))
      .map(({ appid, title }) => ({ appid, title }));
    if (selectedRows.length === 0) {
      setSteamError("请先勾选要导入的游戏。");
      return;
    }
    setSaving(true);
    setSteamError("");
    try {
      const res = await fetch("/api/games/import/steam-owned", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: selectedRows })
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setSteamError(body?.error ?? "Steam 导入失败，请稍后再试。");
        return;
      }
      onSaved(`已从 Steam 导入 ${body?.imported ?? 0} 款，跳过已存在 ${body?.skipped ?? 0} 款`);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function submit(duplicateDecision?: DuplicateDecision) {
    const nextErrors: Record<string, string> = {};
    if (!selected) {
      nextErrors.submit = "请先选择一个搜索结果。";
    }
    if (destination === "ownership") {
      if (acquisitionType === "PURCHASED" && paidAmountCny === "") {
        nextErrors.paidAmountCny = "付费购入必须填写人民币实际支付金额。";
      }
    } else {
      if ((targetPrice !== "") !== (targetCurrency !== "")) {
        nextErrors.targetPrice = "目标价格与币种必须同时填写。";
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !selected) return;

    setSaving(true);
    if (duplicateDecision) setDuplicateMatches([]);
    try {
      const res = await fetch("/api/games/import-candidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination,
          candidateSnapshot: {
            source: selected.source,
            externalId: selected.externalId,
            title: selected.title,
            originalTitle: selected.originalTitle ?? null,
            releaseDate: selected.releaseDate ?? null,
            developer: selected.developers[0] ?? null,
            publisher: selected.publishers[0] ?? null,
            genres: selected.genres.length > 0 ? selected.genres.join(", ") : null,
            coverUrl: selected.coverUrl ?? null,
            platformHint: destination === "ownership" ? platform : undefined
          },
          ownershipInput:
            destination === "ownership"
              ? {
                  platform,
                  mediaFormat,
                  acquisitionType,
                  paidAmountCny: paidAmountCny === "" ? null : Number(paidAmountCny),
                  purchaseDate: purchaseDate || null,
                  store: store || null
                }
              : undefined,
          wishInput:
            destination === "wishlist"
              ? {
                  priority,
                  targetPrice: targetPrice === "" ? null : Number(targetPrice),
                  targetCurrency: targetCurrency || null
                }
              : undefined,
          duplicateDecision
        })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        if (body?.code === "POSSIBLE_DUPLICATE" && Array.isArray(body.matches)) {
          setDuplicateMatches(body.matches);
        }
        setErrors({ submit: body?.error ?? "导入失败，请稍后再试。" });
        return;
      }
      onSaved(destination === "ownership" ? "已加入我的游戏" : "已加入愿望单");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const steamImportable = useMemo(
    () => (steamPreview?.rows ?? []).filter((row) => steamSelected.has(row.appid)).length,
    [steamPreview, steamSelected]
  );

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label="导入游戏">
        <header className="record-drawer-head">
          <div>
            <h2>导入游戏</h2>
            <p>搜索外部数据源，或从 Steam 库批量导入</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <div className="asset-drawer-form" style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          <div className="game-import-tabs" role="tablist" aria-label="导入方式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "search"}
              className={`game-import-tab ${mode === "search" ? "active" : ""}`}
              onClick={() => setMode("search")}
            >
              搜索导入
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "steam"}
              className={`game-import-tab ${mode === "steam" ? "active" : ""}`}
              onClick={() => setMode("steam")}
            >
              Steam 库导入
            </button>
          </div>

          {mode === "search" ? (
            <>
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="search-line" size="card" />
                  搜索游戏
                </h3>
                <input
                  className="input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="输入游戏名称，例如：塞尔达"
                  aria-label="搜索游戏名称"
                />
                {searching && <p className="muted game-import-status">搜索中…</p>}
                {searchErrors.length > 0 && (
                  <p className="form-error">{searchErrors.join("；")} 仍可手动新增游戏。</p>
                )}
                <div className="game-import-candidates">
                  {candidates.map((candidate) => (
                    <button
                      key={`${candidate.source}-${candidate.externalId}`}
                      type="button"
                      className={`game-import-candidate ${selected?.externalId === candidate.externalId ? "active" : ""}`}
                      onClick={() => setSelected(candidate)}
                    >
                      <div className="game-import-candidate-cover">
                        {candidate.coverUrl ? (
                          <img src={proxiedCoverUrl(candidate.coverUrl) ?? undefined} alt="" />
                        ) : (
                          <Icon name="gamepad" size={20} />
                        )}
                      </div>
                      <div className="game-import-candidate-copy">
                        <strong>{candidate.title}</strong>
                        <span>{candidate.releaseDate?.slice(0, 4) ?? ""} · {platformLabel(candidate.source, candidate.platforms)} · {SOURCE_LABEL[candidate.source] ?? candidate.source}</span>
                      </div>
                    </button>
                  ))}
                  {!searching && debouncedQuery && candidates.length === 0 && (
                    <p className="muted game-import-status">没有找到候选。可以手动新增游戏。</p>
                  )}
                </div>
              </div>

              {selected && (
                <>
                  <div className="form-section">
                    <h3 className="section-title">
                      <Icon name="wallet" size="card" />
                      加入方式
                    </h3>
                    <div className="game-import-destination" role="group" aria-label="加入方式">
                      <button type="button" className={`pill ${destination === "ownership" ? "green" : ""}`} aria-pressed={destination === "ownership"} onClick={() => setDestination("ownership")}>加入我的游戏</button>
                      <button type="button" className={`pill ${destination === "wishlist" ? "green" : ""}`} aria-pressed={destination === "wishlist"} onClick={() => setDestination("wishlist")}>加入愿望单</button>
                    </div>
                  </div>

                  {destination === "ownership" ? (
                    <div className="form-section">
                      <h3 className="section-title">
                        <Icon name="shopping-bag-line" size="card" />
                        持有版本
                      </h3>
                      <div className="form-grid two">
                        <div className="field">
                          <span>平台 *</span>
                          <CustomSelect name="platform" value={platform} onChange={setPlatform} options={PLATFORM_OPTIONS} />
                        </div>
                        <div className="field">
                          <span>载体</span>
                          <CustomSelect name="mediaFormat" value={mediaFormat} onChange={setMediaFormat} options={MEDIA_OPTIONS} />
                        </div>
                      </div>
                      <div className="form-grid two">
                        <div className="field">
                          <span>获得方式</span>
                          <CustomSelect name="acquisitionType" value={acquisitionType} onChange={setAcquisitionType} options={ACQUISITION_OPTIONS} />
                        </div>
                        <label className="field">
                          <span>人民币实际支付金额 {acquisitionType === "PURCHASED" ? "*" : ""}</span>
                          <input className="input" value={paidAmountCny} onChange={(e) => setPaidAmountCny(e.target.value)} inputMode="decimal" />
                          {errors.paidAmountCny && <em className="field-error">{errors.paidAmountCny}</em>}
                        </label>
                      </div>
                      <div className="form-grid two">
                        <div className="field">
                          <span>购入日期</span>
                          <DatePicker name="purchaseDate" value={purchaseDate} onChange={setPurchaseDate} />
                        </div>
                        <label className="field">
                          <span>商店</span>
                          <input className="input" value={store} onChange={(e) => setStore(e.target.value)} placeholder="Steam / eShop…" />
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="form-section">
                      <h3 className="section-title">
                        <Icon name="star-line" size="card" />
                        愿望信息
                      </h3>
                      <div className="form-grid two">
                        <div className="field">
                          <span>优先级</span>
                          <CustomSelect name="priority" value={priority} onChange={setPriority} options={PRIORITY_OPTIONS} />
                        </div>
                        <label className="field">
                          <span>目标价格</span>
                          <input className="input" value={targetPrice} onChange={(e) => setTargetPrice(e.target.value)} inputMode="decimal" />
                          {errors.targetPrice && <em className="field-error">{errors.targetPrice}</em>}
                        </label>
                      </div>
                      <label className="field">
                        <span>币种</span>
                        <input className="input" value={targetCurrency} onChange={(e) => setTargetCurrency(e.target.value)} placeholder="CNY / USD / JPY" maxLength={3} />
                      </label>
                    </div>
                  )}
                  {duplicateMatches.length > 0 && (
                    <div className="form-section game-import-duplicate-panel">
                      <h3 className="section-title">
                        <Icon name="git-merge-line" size="card" />
                        发现疑似重复档案
                      </h3>
                      <p className="muted">请选择导入位置；未作选择前不会写入新的记录。</p>
                      <div className="game-import-candidates">
                        {duplicateMatches.map((match) => (
                          <button
                            className="game-import-candidate"
                            type="button"
                            key={match.gameId}
                            onClick={() => void submit({ action: "use_existing", targetGameId: match.gameId })}
                          >
                            <div className="game-import-candidate-copy"><strong>导入到「{match.title}」</strong><span>复用已有档案并新增当前版本</span></div>
                          </button>
                        ))}
                      </div>
                      <button className="btn secondary" type="button" disabled={saving} onClick={() => void submit({ action: "create_separate" })}>仍创建独立游戏</button>
                    </div>
                  )}
                  {errors.submit && <p className="form-error">{errors.submit}</p>}
                </>
              )}
            </>
          ) : (
            <>
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="gamepad" size="card" />
                  Steam 库
                </h3>
                <div className="form-grid two">
                  <label className="field">
                    <span>SteamID64</span>
                    <input className="input" value={steamId} onChange={(e) => setSteamId(e.target.value)} placeholder="留空使用设置页默认 SteamID" />
                  </label>
                  <div className="field" style={{ justifyContent: "flex-end" }}>
                    <button className="btn" type="button" disabled={steamLoading} onClick={loadSteamPreview}>
                      {steamLoading ? "加载中…" : "获取游戏库"}
                    </button>
                  </div>
                </div>
                {steamError && <p className="form-error">{steamError}</p>}
                {steamMessage && <p className="muted game-import-status">{steamMessage}</p>}
                {steamPreview && (
                  <>
                    <p className="muted game-import-status">
                      共 {steamPreview.rows.length} 款：新档案 {steamPreview.counts.NEW_GAME}、追加版本 {steamPreview.counts.ADD_OWNERSHIP}、
                      疑似重复 {steamPreview.counts.POSSIBLE_DUPLICATE}、已存在 {steamPreview.counts.EXACT_OWNERSHIP_EXISTS}
                    </p>
                    {(steamPreview.warnings ?? []).map((warning) => (
                      <p className="muted game-import-status" key={warning}>⚠ {warning}</p>
                    ))}
                    <div className="game-import-candidates">
                      {steamPreview.rows.map((row) => (
                        <button
                          key={row.appid}
                          type="button"
                          className={`game-import-candidate ${steamSelected.has(row.appid) ? "active" : ""} game-import-candidate-${row.klass.toLowerCase()}`}
                          onClick={() => toggleSteamRow(row.appid)}
                        >
                          <div className="game-import-candidate-cover">
                            {row.coverUrl ? (
                              <img src={proxiedCoverUrl(row.coverUrl) ?? undefined} alt="" loading="lazy" />
                            ) : (
                              <Icon name="gamepad" size={20} />
                            )}
                          </div>
                          <div className="game-import-candidate-copy">
                            <strong>{row.title}</strong>
                            <span>
                              <span className="pill">{STEAM_CLASS_LABEL[row.klass]}</span> · {row.klass === "POSSIBLE_DUPLICATE" ? "请先确认是否重复" : row.klass === "EXACT_OWNERSHIP_EXISTS" ? "已拥有" : "可勾选导入"}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
        <footer className="record-drawer-footer">
          <button className="btn secondary" type="button" onClick={onClose}>取消</button>
          {mode === "search" ? (
            <button className="btn primary" type="button" disabled={saving || !selected} onClick={() => void submit()}>
              {saving ? "导入中…" : destination === "ownership" ? "加入我的游戏" : "加入愿望单"}
            </button>
          ) : (
            <button className="btn primary" type="button" disabled={saving || !steamPreview || steamImportable === 0} onClick={applySteam}>
              {saving ? "导入中…" : `导入已选 ${steamImportable} 款`}
            </button>
          )}
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
