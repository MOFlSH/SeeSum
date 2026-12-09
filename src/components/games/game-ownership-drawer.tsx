"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { FormEvent, useState } from "react";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { gameAcquisitionTypeLabel } from "@/lib/format";
import {
  defaultMediaFormatForPlatform,
  isPlatformMediaCombinationValid,
  isReservedPlatformValue,
  normalizeSelectablePlatform,
  platformGroupOf
} from "@/lib/games/platforms";
import { GamePlatformPicker } from "@/components/games/game-platform-picker";
import { useDialogFocus } from "@/components/use-dialog-focus";
import type { GameDTO, GameOwnershipDTO, GamePlatformCategory, GamePlatformGroup } from "@/lib/games/types";

const ACQUISITION_OPTIONS = ["PURCHASED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION", "BORROWED"].map(
  (value) => ({ value, label: gameAcquisitionTypeLabel[value] ?? value })
);

export function GameOwnershipDrawer({
  game,
  ownership,
  acquireMode = false,
  initialPlatform = "",
  initialCategory = "",
  onClose,
  onSaved
}: {
  game: GameDTO;
  ownership?: GameOwnershipDTO | null;
  acquireMode?: boolean;
  initialPlatform?: string;
  initialCategory?: GamePlatformCategory | "";
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const isEdit = Boolean(ownership);
  const originalPlatform = ownership?.platform ?? "";
  const originalMediaFormat = ownership?.mediaFormat ?? "";
  const startingPlatform = normalizeSelectablePlatform(
    ownership?.platform
    ?? ((acquireMode ? game.wish?.desiredPlatform ?? "" : "") || initialPlatform)
  );
  const startingCategory: GamePlatformGroup | "" = startingPlatform
    ? platformGroupOf(startingPlatform)
    : initialCategory ?? "";
  const [category, setCategory] = useState<GamePlatformGroup | "">(startingCategory);
  const [platform, setPlatform] = useState(startingPlatform);
  const [mediaFormat, setMediaFormat] = useState<string>(
    ownership?.mediaFormat ?? (startingPlatform ? defaultMediaFormatForPlatform(startingPlatform) : "")
  );
  const [acquisitionType, setAcquisitionType] = useState<string>(ownership?.acquisitionType ?? (acquireMode ? "PURCHASED" : "FREE_CLAIM"));
  const [purchaseDate, setPurchaseDate] = useState(ownership ? (ownership.purchaseDate ? isoDate(ownership.purchaseDate) : "") : todayDate());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const title = isEdit ? "编辑持有版本" : acquireMode ? "已购入（愿望单转持有）" : "新增持有版本";
  const endpoint = isEdit
    ? `/api/games/${game.id}/ownerships/${ownership?.id}`
    : acquireMode ? `/api/games/${game.id}/wish/acquire` : `/api/games/${game.id}/ownerships`;

  function closeDrawer() {
    if (!saving) onClose();
  }

  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextErrors: Record<string, string> = {};
    if (!platform || isReservedPlatformValue(platform)) nextErrors.platform = "请选择具体平台。";
    if (!mediaFormat) nextErrors.mediaFormat = "请选择载体。";
    else if (
      platform &&
      !isPlatformMediaCombinationValid({
        platform,
        mediaFormat,
        originalPlatform,
        originalMediaFormat
      })
    ) {
      nextErrors.mediaFormat = "该载体与所选平台不兼容，请重新选择。";
    }
    const paidAmountText = String(data.get("paidAmountCny") ?? "").trim();
    const paidAmountCny = paidAmountText ? Number(paidAmountText) : null;
    if (paidAmountText && (paidAmountCny === null || !Number.isFinite(paidAmountCny) || paidAmountCny < 0)) {
      nextErrors.paidAmountCny = "人民币实际支付金额必须是大于等于 0 的数字。";
    } else if (acquisitionType === "PURCHASED" && paidAmountCny == null) {
      nextErrors.paidAmountCny = "付费购入必须填写人民币实际支付金额。";
    }
    const originalPriceText = String(data.get("originalPrice") ?? "").trim();
    const originalPrice = originalPriceText ? Number(originalPriceText) : null;
    if (originalPriceText && (originalPrice === null || !Number.isFinite(originalPrice) || originalPrice < 0)) {
      nextErrors.originalPrice = "原币金额必须是大于等于 0 的数字。";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      platform,
      editionName: String(data.get("editionName") ?? "") || null,
      region: String(data.get("region") ?? "") || null,
      mediaFormat,
      acquisitionType,
      store: String(data.get("store") ?? "") || null,
      purchaseChannel: String(data.get("purchaseChannel") ?? "") || null,
      orderNumber: String(data.get("orderNumber") ?? "") || null,
      originalPrice,
      originalCurrency: String(data.get("originalCurrency") ?? "") || null,
      paidAmountCny: paidAmountCny,
      purchaseDate: purchaseDate || null
    };

    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setErrors({ submit: body?.error ?? "保存失败，请稍后再试。" });
        return;
      }
      onSaved?.(isEdit ? "持有版本已更新" : acquireMode ? "已转为持有版本，愿望信息已移除" : "持有版本已新增");
      onClose();
    } catch {
      setErrors({ submit: "网络异常，未能保存持有版本，请重试。" });
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside ref={dialogRef} className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{game.title}</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <form className="asset-drawer-form" id="game-ownership-form" onSubmit={submit}>
          <div className="form-section">
            <h3 className="section-title">版本信息</h3>
            <GamePlatformPicker
              platform={platform}
              mediaFormat={mediaFormat}
              category={category}
              isEditing={isEdit}
              originalPlatform={originalPlatform}
              originalMediaFormat={originalMediaFormat}
              onChange={(next) => {
                setPlatform(next.platform);
                setMediaFormat(next.mediaFormat);
                setCategory(next.category);
              }}
              platformError={errors.platform}
              mediaError={errors.mediaFormat}
            />
            <div className="form-grid two">
              <label className="field">
                <span>版本名</span>
                <input className="input" name="editionName" defaultValue={ownership?.editionName ?? ""} placeholder="标准版 / 豪华版…" />
              </label>
              <label className="field">
                <span>区服</span>
                <input className="input" name="region" defaultValue={ownership?.region ?? ""} placeholder="CN / HK / JP / US" />
              </label>
            </div>
          </div>

          <div className="form-section">
            <h3 className="section-title">获取与来源</h3>
            <div className="form-grid two">
              <div className="field">
                <span>获得方式</span>
                <CustomSelect name="acquisitionType" value={acquisitionType} onChange={setAcquisitionType} options={ACQUISITION_OPTIONS} />
              </div>
              <label className="field">
                <span>商店</span>
                <input className="input" name="store" defaultValue={ownership?.store ?? ""} placeholder="Steam / Nintendo eShop…" />
              </label>
            </div>
            <div className="form-grid two">
              <label className="field">
                <span>购买渠道</span>
                <input className="input" name="purchaseChannel" defaultValue={ownership?.purchaseChannel ?? ""} placeholder="淘宝 / 京东 / 线下…" />
              </label>
              <label className="field">
                <span>订单号</span>
                <input className="input" name="orderNumber" defaultValue={ownership?.orderNumber ?? ""} />
              </label>
            </div>
          </div>

          <div className="form-section">
            <h3 className="section-title">金额与日期</h3>
            <div className="form-grid two">
              <label className="field">
                <span>人民币实际支付金额 {acquisitionType === "PURCHASED" ? "*" : ""}</span>
                <input className="input" name="paidAmountCny" defaultValue={ownership?.paidAmountCny != null ? String(ownership.paidAmountCny) : ""} inputMode="decimal" placeholder={acquisitionType === "PURCHASED" ? "填写实际支付金额" : "免费 / 赠送 / 借用可留空"} aria-invalid={Boolean(errors.paidAmountCny)} aria-describedby={errors.paidAmountCny ? "game-ownership-paid-error" : undefined} />
                {errors.paidAmountCny && <em id="game-ownership-paid-error" className="field-error">{errors.paidAmountCny}</em>}
              </label>
              <div className="field">
                <span>购入 / 获得日期</span>
                <DatePicker name="purchaseDate" value={purchaseDate} onChange={setPurchaseDate} />
              </div>
            </div>
            <div className="form-grid two">
              <label className="field">
                <span>原币金额</span>
                <input className="input" name="originalPrice" defaultValue={ownership?.originalPrice != null ? String(ownership.originalPrice) : ""} inputMode="decimal" aria-invalid={Boolean(errors.originalPrice)} aria-describedby={errors.originalPrice ? "game-ownership-original-error" : undefined} />
                {errors.originalPrice && <em id="game-ownership-original-error" className="field-error">{errors.originalPrice}</em>}
              </label>
              <label className="field">
                <span>原币币种</span>
                <input className="input" name="originalCurrency" defaultValue={ownership?.originalCurrency ?? ""} placeholder="CNY / USD / JPY" maxLength={3} />
              </label>
            </div>
          </div>
          {errors.submit && <p className="form-error" role="alert">{errors.submit}</p>}
        </form>
        <footer className="record-drawer-footer">
          <button className="btn secondary" type="button" disabled={saving} onClick={closeDrawer}>取消</button>
          <button className="btn primary" type="submit" form="game-ownership-form" disabled={saving}>
            {saving ? "保存中…" : isEdit ? "保存修改" : acquireMode ? "确认已购入" : "新增版本"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
