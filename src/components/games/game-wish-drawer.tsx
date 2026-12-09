"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { FormEvent, useState } from "react";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { GamePlatformPicker } from "@/components/games/game-platform-picker";
import { isReservedPlatformValue, normalizeSelectablePlatform, platformGroupOf } from "@/lib/games/platforms";
import type { GameDTO, GamePlatformCategory, GamePlatformGroup } from "@/lib/games/types";

const PRIORITY_OPTIONS = [
  { value: "HIGH", label: "高" },
  { value: "MEDIUM", label: "中" },
  { value: "LOW", label: "低" }
];

export function GameWishDrawer({
  game,
  initialPlatform = "",
  initialCategory = "",
  onClose,
  onSaved
}: {
  game: GameDTO;
  initialPlatform?: string;
  initialCategory?: GamePlatformCategory | "";
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const wish = game.wish;
  const startingPlatform = normalizeSelectablePlatform(wish?.desiredPlatform ?? initialPlatform);
  const [platform, setPlatform] = useState(startingPlatform);
  const [category, setCategory] = useState<GamePlatformGroup | "">(
    startingPlatform ? platformGroupOf(startingPlatform) : initialCategory ?? ""
  );
  const [priority, setPriority] = useState(wish?.priority ?? "MEDIUM");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function closeDrawer() {
    if (!saving) onClose();
  }

  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const targetPrice = data.get("targetPrice") ? Number(data.get("targetPrice")) : null;
    const nextErrors: Record<string, string> = {};
    if (category && (!platform || isReservedPlatformValue(platform))) {
      nextErrors.desiredPlatform = "选择游戏分类后请选择具体平台。";
    }
    if (targetPrice != null && (Number.isNaN(targetPrice) || targetPrice < 0)) {
      nextErrors.targetPrice = "目标价格必须是大于等于 0 的数字。";
    }
    const targetCurrency = String(data.get("targetCurrency") ?? "").trim();
    if ((targetPrice != null) !== Boolean(targetCurrency)) {
      nextErrors.targetPrice = "目标价格与币种必须同时填写。";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const res = await fetch(`/api/games/${game.id}/wish`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          desiredPlatform: platform || null,
          priority,
          targetPrice,
          targetCurrency: targetCurrency || null,
          notes: String(data.get("notes") ?? "") || null
        })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setErrors({ submit: body?.error ?? "保存失败，请稍后再试。" });
        return;
      }
      onSaved?.(wish ? "愿望信息已更新" : "已加入愿望单");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside ref={dialogRef} className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label="愿望单">
        <header className="record-drawer-head">
          <div>
            <h2>{wish ? "编辑愿望" : "加入愿望单"}</h2>
            <p>{game.title}</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <form className="asset-drawer-form" id="game-wish-form" onSubmit={submit}>
          <div className="form-section">
            <h3 className="section-title">期望信息</h3>
            <GamePlatformPicker
              platform={platform}
              category={category}
              showMedia={false}
              allowEmptyPlatform
              onChange={(next) => {
                setPlatform(next.platform);
                setCategory(next.category);
              }}
              platformError={errors.desiredPlatform}
            />
            <div className="form-grid two">
              <div className="field">
                <span>优先级</span>
                <CustomSelect name="priority" value={priority} onChange={(v) => setPriority(v as typeof priority)} options={PRIORITY_OPTIONS} />
              </div>
              <label className="field">
                <span>目标价格</span>
                <input className="input" name="targetPrice" defaultValue={wish?.targetPrice != null ? String(wish.targetPrice) : ""} inputMode="decimal" />
                {errors.targetPrice && <em className="field-error">{errors.targetPrice}</em>}
              </label>
            </div>
            <label className="field">
              <span>币种</span>
              <input className="input" name="targetCurrency" defaultValue={wish?.targetCurrency ?? ""} placeholder="CNY / USD / JPY" maxLength={3} />
            </label>
            <label className="field">
              <span>备注</span>
              <textarea className="textarea" name="notes" defaultValue={wish?.notes ?? ""} rows={3} placeholder="为什么想买？等什么价位？" />
            </label>
          </div>
          {errors.submit && <p className="form-error">{errors.submit}</p>}
        </form>
        <footer className="record-drawer-footer">
          <button className="btn secondary" type="button" disabled={saving} onClick={closeDrawer}>取消</button>
          <button className="btn primary" type="submit" form="game-wish-form" disabled={saving}>
            {saving ? "保存中…" : wish ? "保存修改" : "加入愿望单"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
