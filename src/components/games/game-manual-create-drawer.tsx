"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { FormEvent, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { gameAcquisitionTypeLabel, gamePlayStatusLabel } from "@/lib/format";
import { isMediaFormatAllowed, isReservedPlatformValue } from "@/lib/games/platforms";
import { GamePlatformPicker } from "@/components/games/game-platform-picker";
import type { GameDTO, GamePlatformCategory } from "@/lib/games/types";
import { buildManualCreatePayload, createManualGameDraft, updateManualGameDraft } from "./game-manual-create-state";

const PLAY_STATUS_OPTIONS = ["BACKLOG", "PLAYING", "FINISHED", "COMPLETED", "PAUSED", "DROPPED", "ARCHIVED"].map(
  (value) => ({ value, label: gamePlayStatusLabel[value] ?? value })
);
const ACQUISITION_OPTIONS = ["PURCHASED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION", "BORROWED"].map((value) => ({
  value,
  label: gameAcquisitionTypeLabel[value] ?? value
}));
const PRIORITY_OPTIONS = [
  { value: "HIGH", label: "高" },
  { value: "MEDIUM", label: "中" },
  { value: "LOW", label: "低" }
];

export function GameManualCreateDrawer({
  initialPlatform = "",
  initialCategory = "",
  onClose,
  onSaved
}: {
  initialPlatform?: string;
  initialCategory?: GamePlatformCategory | "";
  onClose: () => void;
  onSaved?: (game: GameDTO, message: string) => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState(() => createManualGameDraft({
    platform: initialPlatform,
    category: initialCategory
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [submitState, setSubmitState] = useState<"idle" | "unknown">("idle");
  const dialogRef = useDialogFocus({ onClose: closeDrawer });
  const updateDraft = (changes: Partial<typeof draft>) => setDraft((current) => updateManualGameDraft(current, changes));
  const bindText = (field: keyof typeof draft) => ({
    value: draft[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => updateDraft({ [field]: event.target.value })
  });

  function goNext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!draft.title.trim()) nextErrors.title = "请填写游戏名称。";
    const ratingValue = draft.rating === "" ? null : Number(draft.rating);
    if (ratingValue != null && (!Number.isFinite(ratingValue) || ratingValue < 1 || ratingValue > 10 || !Number.isInteger(ratingValue * 2))) {
      nextErrors.rating = "评分需在 1.0–10.0 之间，步进 0.5。";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      setStep(2);
    }
  }

  function closeDrawer() {
    if (!saving) onClose();
  }

  function goBack() {
    if (!saving) setStep(1);
  }

  function armRetry() {
    setSubmitState("idle");
    setErrors((current) => {
      const next = { ...current };
      delete next.submit;
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (submitState === "unknown") {
      setErrors((current) => ({ ...current, submit: "请先确认游戏库中没有这条记录，再点击“确认未创建，重试”。" }));
      return;
    }
    const nextErrors: Record<string, string> = {};
    if (!draft.title.trim()) nextErrors.title = "请填写游戏名称。";
    if (draft.destination === "ownership") {
      if (!draft.platform || isReservedPlatformValue(draft.platform)) nextErrors.platform = "请选择具体平台。";
      else if (!draft.mediaFormat) nextErrors.mediaFormat = "请选择载体。";
      else if (!isMediaFormatAllowed(draft.platform, draft.mediaFormat)) {
        nextErrors.mediaFormat = "该载体与所选平台不兼容，请重新选择。";
      }
    }
    if (draft.destination === "ownership" && draft.acquisitionType === "PURCHASED" && !draft.paidAmountCny.trim()) {
      nextErrors.paidAmountCny = "付费购入必须填写人民币实际支付金额。";
    }
    if (draft.destination === "wishlist") {
      if (draft.wishCategory && (!draft.desiredPlatform || isReservedPlatformValue(draft.desiredPlatform))) {
        nextErrors.desiredPlatform = "选择游戏分类后请选择具体平台。";
      }
      const targetPrice = draft.targetPrice.trim();
      const targetCurrency = draft.targetCurrency.trim();
      if ((targetPrice !== "") !== (targetCurrency !== "")) nextErrors.targetPrice = "目标价格与币种必须同时填写。";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setErrors((current) => {
      const next = { ...current };
      delete next.submit;
      return next;
    });
    setSaving(true);
    try {
      let response: Response;
      let body: unknown;
      try {
        response = await fetch("/api/games/manual-create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildManualCreatePayload(draft))
        });
        body = await response.json().catch(() => null);
      } catch {
        setSubmitState("unknown");
        setErrors((current) => ({
          ...current,
          submit: "无法确认创建结果。请先刷新游戏库确认是否已创建，再决定是否重试。"
        }));
        return;
      }

      if (!response.ok) {
        const responseBody = body as { error?: unknown } | null;
        setSubmitState("idle");
        setErrors({ submit: typeof responseBody?.error === "string" ? responseBody.error : "创建失败，请稍后再试。" });
        return;
      }

      if (!body || typeof body !== "object") {
        setSubmitState("unknown");
        setErrors({ submit: "服务器已返回成功，但客户端无法确认创建结果。请先刷新游戏库确认是否已创建，再决定是否重试。" });
        return;
      }

      setSubmitState("idle");
      onSaved?.(body as GameDTO, draft.destination === "ownership" ? "游戏及持有版本已创建" : "游戏已加入愿望单");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside ref={dialogRef} className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label="新增游戏">
        <header className="record-drawer-head">
          <div>
            <h2>新增游戏</h2>
            <p>先建立档案，再选择加入我的游戏或愿望单。</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <form className="asset-drawer-form" id="game-manual-create-form" onSubmit={step === 1 ? goNext : submit}>
          <div className="game-manual-create-steps" aria-label="新增步骤">
            <span className={step === 1 ? "active" : ""} aria-current={step === 1 ? "step" : undefined}>1. 档案信息</span>
            <span className={step === 2 ? "active" : ""} aria-current={step === 2 ? "step" : undefined}>2. 归属方式</span>
          </div>
          {step === 1 ? (
            <div className="form-section">
              <h3 className="section-title">
                <Icon name="file-list-3" size="card" />
                档案信息
              </h3>
              <label className="field"><span>游戏名称 *</span><input className="input" name="title" placeholder="例如：塞尔达传说 王国之泪" data-dialog-autofocus {...bindText("title")} />{errors.title && <em className="field-error">{errors.title}</em>}</label>
              <label className="field"><span>原始名称 / 外文名</span><input className="input" name="originalTitle" {...bindText("originalTitle")} /></label>
              <label className="field"><span>排序名称</span><input className="input" name="sortTitle" placeholder="留空使用游戏名称" {...bindText("sortTitle")} /></label>
              <div className="form-grid two">
                <label className="field"><span>开发商</span><input className="input" name="developer" {...bindText("developer")} /></label>
                <label className="field"><span>发行商</span><input className="input" name="publisher" {...bindText("publisher")} /></label>
              </div>
              <div className="form-grid two">
                <div className="field"><span>发售日期</span><DatePicker name="releaseDate" value={draft.releaseDate} onChange={(releaseDate) => updateDraft({ releaseDate })} /></div>
                <label className="field"><span>类型（逗号分隔）</span><input className="input" name="genres" placeholder="动作, 冒险" {...bindText("genres")} /></label>
              </div>
              <div className="form-grid two">
                <div className="field"><span>游玩状态</span><CustomSelect name="playStatus" value={draft.playStatus} onChange={(playStatus) => updateDraft({ playStatus })} options={PLAY_STATUS_OPTIONS} /></div>
                <label className="field"><span>评分（1.0–10.0）</span><input className="input" name="rating" {...bindText("rating")} inputMode="decimal" placeholder="留空表示未评分" />{errors.rating && <em className="field-error">{errors.rating}</em>}</label>
              </div>
              <label className="field"><span>备注</span><textarea className="textarea" name="notes" rows={3} {...bindText("notes")} /></label>
            </div>
          ) : (
            <div className="form-section">
              <h3 className="section-title">
                <Icon name="wallet" size="card" />
                加入方式
              </h3>
              <div className="game-import-destination" role="group" aria-label="加入方式">
                <button type="button" className={`pill ${draft.destination === "ownership" ? "green" : ""}`} aria-pressed={draft.destination === "ownership"} onClick={() => updateDraft({ destination: "ownership" })}>加入我的游戏</button>
                <button type="button" className={`pill ${draft.destination === "wishlist" ? "green" : ""}`} aria-pressed={draft.destination === "wishlist"} onClick={() => updateDraft({ destination: "wishlist" })}>加入愿望单</button>
              </div>
              {draft.destination === "ownership" ? (
                <>
                  <GamePlatformPicker
                    platform={draft.platform}
                    mediaFormat={draft.mediaFormat}
                    category={draft.platformCategory}
                    isEditing={false}
                    onChange={(next) => updateDraft({
                      platform: next.platform,
                      mediaFormat: next.mediaFormat,
                      platformCategory: next.category
                    })}
                    platformError={errors.platform}
                    mediaError={errors.mediaFormat}
                  />
                  <div className="form-grid two">
                    <div className="field"><span>获得方式</span><CustomSelect name="acquisitionType" value={draft.acquisitionType} onChange={(acquisitionType) => updateDraft({ acquisitionType })} options={ACQUISITION_OPTIONS} /></div>
                    <label className="field"><span>人民币实际支付金额 {draft.acquisitionType === "PURCHASED" ? "*" : ""}</span><input className="input" name="paidAmountCny" inputMode="decimal" {...bindText("paidAmountCny")} />{errors.paidAmountCny && <em className="field-error">{errors.paidAmountCny}</em>}</label>
                  </div>
                  <div className="form-grid two">
                    <div className="field"><span>购入日期</span><DatePicker name="purchaseDate" value={draft.purchaseDate} onChange={(purchaseDate) => updateDraft({ purchaseDate })} /></div>
                    <label className="field"><span>商店</span><input className="input" name="store" placeholder="Steam / eShop…" {...bindText("store")} /></label>
                  </div>
                </>
              ) : (
                <>
                  <GamePlatformPicker
                    platform={draft.desiredPlatform}
                    category={draft.wishCategory}
                    showMedia={false}
                    allowEmptyPlatform
                    onChange={(next) => updateDraft({
                      desiredPlatform: next.platform,
                      wishCategory: next.category
                    })}
                    platformError={errors.desiredPlatform}
                  />
                  <div className="form-grid two">
                    <div className="field"><span>优先级</span><CustomSelect name="priority" value={draft.priority} onChange={(priority) => updateDraft({ priority })} options={PRIORITY_OPTIONS} /></div>
                    <label className="field"><span>目标价格</span><input className="input" name="targetPrice" inputMode="decimal" {...bindText("targetPrice")} />{errors.targetPrice && <em className="field-error">{errors.targetPrice}</em>}</label>
                  </div>
                  <label className="field"><span>币种</span><input className="input" name="targetCurrency" maxLength={3} placeholder="CNY / USD / JPY" {...bindText("targetCurrency")} /></label>
                  <label className="field"><span>愿望备注</span><textarea className="textarea" name="wishNotes" rows={3} {...bindText("wishNotes")} /></label>
                </>
              )}
              {errors.submit && (
                <div className="form-error-banner game-manual-create-submit-error" role="alert">
                  <span>{errors.submit}</span>
                  {submitState === "unknown" && (
                    <button className="btn secondary btn-compact" type="button" onClick={armRetry}>
                      确认未创建，重试
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
        <footer className="record-drawer-footer">
          <button className="btn secondary" type="button" disabled={saving} onClick={step === 1 ? closeDrawer : goBack}> {step === 1 ? "取消" : "上一步"}</button>
          <button className="btn primary" type="submit" form="game-manual-create-form" disabled={saving}>{saving ? "创建中…" : step === 1 ? "下一步" : "完成创建"}</button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
