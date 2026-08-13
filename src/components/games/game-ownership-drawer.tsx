"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { DatePicker, todayDate } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { gameAcquisitionTypeLabel, gameMediaFormatV2Label } from "@/lib/format";
import type { GameDTO } from "@/lib/games/types";

const MEDIA_OPTIONS = ["DIGITAL", "CARTRIDGE", "DISC"].map((value) => ({
  value,
  label: gameMediaFormatV2Label[value] ?? value
}));
const ACQUISITION_OPTIONS = ["PURCHASED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION", "BORROWED"].map(
  (value) => ({ value, label: gameAcquisitionTypeLabel[value] ?? value })
);
const PLATFORM_OPTIONS = ["Steam", "Switch", "PS5", "PS4", "Xbox", "Epic", "GOG", "AppStore", "Other"].map(
  (v) => ({ value: v, label: v })
);

export function GameOwnershipDrawer({
  game,
  acquireMode = false,
  onClose,
  onSaved
}: {
  game: GameDTO;
  acquireMode?: boolean;
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const [mediaFormat, setMediaFormat] = useState("DIGITAL");
  const [acquisitionType, setAcquisitionType] = useState(acquireMode ? "PURCHASED" : "FREE_CLAIM");
  const [platform, setPlatform] = useState("Steam");
  const [purchaseDate, setPurchaseDate] = useState(todayDate());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const title = acquireMode ? "已购入（愿望单转持有）" : "新增持有版本";
  const endpoint = acquireMode ? `/api/games/${game.id}/wish/acquire` : `/api/games/${game.id}/ownerships`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextErrors: Record<string, string> = {};
    if (!platform) nextErrors.platform = "请选择平台。";
    const paidAmountCny = data.get("paidAmountCny") ? Number(data.get("paidAmountCny")) : null;
    if (acquisitionType === "PURCHASED" && (paidAmountCny == null || Number.isNaN(paidAmountCny))) {
      nextErrors.paidAmountCny = "付费购入必须填写人民币实际支付金额。";
    }
    if (paidAmountCny != null && paidAmountCny < 0) {
      nextErrors.paidAmountCny = "金额不能为负数。";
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
      originalPrice: data.get("originalPrice") ? Number(data.get("originalPrice")) : null,
      originalCurrency: String(data.get("originalCurrency") ?? "") || null,
      paidAmountCny: paidAmountCny,
      purchaseDate: purchaseDate || null
    };

    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setErrors({ submit: body?.error ?? "保存失败，请稍后再试。" });
        return;
      }
      onSaved?.(acquireMode ? "已转为持有版本，愿望信息已移除" : "持有版本已新增");
      onClose();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{game.title}</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <form className="asset-drawer-form" id="game-ownership-form" onSubmit={submit} style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          <div className="form-section">
            <h3 className="section-title">版本信息</h3>
            <div className="form-grid two">
              <div className="field">
                <span>平台 *</span>
                <CustomSelect name="platform" value={platform} onChange={setPlatform} options={PLATFORM_OPTIONS} />
                {errors.platform && <em className="field-error">{errors.platform}</em>}
              </div>
              <label className="field">
                <span>版本名（标准版 / 豪华版…）</span>
                <input className="input" name="editionName" placeholder="标准版" />
              </label>
            </div>
            <div className="form-grid three">
              <div className="field">
                <span>载体</span>
                <CustomSelect name="mediaFormat" value={mediaFormat} onChange={setMediaFormat} options={MEDIA_OPTIONS} />
              </div>
              <div className="field">
                <span>获得方式</span>
                <CustomSelect name="acquisitionType" value={acquisitionType} onChange={setAcquisitionType} options={ACQUISITION_OPTIONS} />
              </div>
              <label className="field">
                <span>区服</span>
                <input className="input" name="region" placeholder="CN / HK / JP / US" />
              </label>
            </div>
            <div className="form-grid two">
              <label className="field">
                <span>商店</span>
                <input className="input" name="store" placeholder="Steam / Nintendo eShop…" />
              </label>
              <label className="field">
                <span>购买渠道</span>
                <input className="input" name="purchaseChannel" placeholder="淘宝 / 京东 / 线下…" />
              </label>
            </div>
            <label className="field">
              <span>订单号</span>
              <input className="input" name="orderNumber" />
            </label>
          </div>

          <div className="form-section">
            <h3 className="section-title">金额与日期</h3>
            <div className="form-grid two">
              <label className="field">
                <span>原币金额</span>
                <input className="input" name="originalPrice" inputMode="decimal" />
              </label>
              <label className="field">
                <span>原币币种</span>
                <input className="input" name="originalCurrency" placeholder="CNY / USD / JPY" maxLength={3} />
              </label>
            </div>
            <label className="field">
              <span>人民币实际支付金额 {acquisitionType === "PURCHASED" ? "*" : ""}</span>
              <input className="input" name="paidAmountCny" inputMode="decimal" placeholder={acquisitionType === "PURCHASED" ? "填写实际支付金额" : "免费 / 赠送 / 借用可留空"} />
              {errors.paidAmountCny && <em className="field-error">{errors.paidAmountCny}</em>}
            </label>
            <div className="field">
              <span>购入 / 获得日期</span>
              <DatePicker name="purchaseDate" value={purchaseDate} onChange={setPurchaseDate} />
            </div>
          </div>
          {errors.submit && <p className="form-error">{errors.submit}</p>}
        </form>
        <footer className="record-drawer-footer">
          <button className="btn" type="button" onClick={onClose}>取消</button>
          <button className="btn primary" type="submit" form="game-ownership-form" disabled={saving}>
            {saving ? "保存中…" : acquireMode ? "确认已购入" : "新增版本"}
          </button>
        </footer>
      </aside>
    </div>
  );
}
