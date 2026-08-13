"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DatePicker, todayDate } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { gameAcquisitionTypeLabel, gameMediaFormatV2Label } from "@/lib/format";
import { abortRequest, isAbortError } from "@/lib/request-abort";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { NormalizedGameCandidate } from "@/lib/game-metadata/types";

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

type Destination = "ownership" | "wishlist";

function platformLabel(source: string, platforms: string[]): string {
  if (platforms.length > 0) return platforms.slice(0, 3).join(" / ");
  return SOURCE_LABEL[source] ?? source;
}

export function GameImportDrawer({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const router = useRouter();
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
  const [saving, setSaving] = useState(false);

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

  async function submit() {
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
              : undefined
        })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setErrors({ submit: body?.error ?? "导入失败，请稍后再试。" });
        return;
      }
      onSaved(destination === "ownership" ? "已加入我的游戏" : "已加入愿望单");
      onClose();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel" role="dialog" aria-modal="true" aria-label="搜索导入游戏">
        <header className="record-drawer-head">
          <div>
            <h2>搜索导入</h2>
            <p>搜索外部数据源并加入我的游戏或愿望单</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <div className="asset-drawer-form" style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          <div className="form-section">
            <h3 className="section-title">搜索游戏</h3>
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
                <h3 className="section-title">加入方式</h3>
                <div className="game-import-destination" role="group" aria-label="加入方式">
                  <button type="button" className={`pill ${destination === "ownership" ? "green" : ""}`} aria-pressed={destination === "ownership"} onClick={() => setDestination("ownership")}>加入我的游戏</button>
                  <button type="button" className={`pill ${destination === "wishlist" ? "green" : ""}`} aria-pressed={destination === "wishlist"} onClick={() => setDestination("wishlist")}>加入愿望单</button>
                </div>
              </div>

              {destination === "ownership" ? (
                <div className="form-section">
                  <h3 className="section-title">持有版本</h3>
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
                  <h3 className="section-title">愿望信息</h3>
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
              {errors.submit && <p className="form-error">{errors.submit}</p>}
            </>
          )}
        </div>
        <footer className="record-drawer-footer">
          <button className="btn" type="button" onClick={onClose}>取消</button>
          <button className="btn primary" type="button" disabled={saving || !selected} onClick={submit}>
            {saving ? "导入中…" : destination === "ownership" ? "加入我的游戏" : "加入愿望单"}
          </button>
        </footer>
      </aside>
    </div>
  );
}
