"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DatePicker, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { platformDisplayLabel } from "@/lib/games/platforms";
import type { GameOwnershipDTO } from "@/lib/games/types";

export type OwnershipActionMode = "sell" | "return" | "end_access";

export function GameOwnershipActions({
  gameId,
  ownership,
  mode,
  onClose,
  onToast
}: {
  gameId: string;
  ownership: GameOwnershipDTO;
  mode: OwnershipActionMode;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const router = useRouter();
  const [soldAmountCny, setSoldAmountCny] = useState("");
  const [soldDate, setSoldDate] = useState(todayDate());
  const [soldChannel, setSoldChannel] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const title = mode === "sell" ? "卖出持有版本" : mode === "return" ? "归还借用版本" : "结束订阅访问权";
  const endpoint = `/api/games/${gameId}/ownerships/${ownership.id}/${mode === "end_access" ? "end-access" : mode}`;

  async function submit() {
    const nextErrors: Record<string, string> = {};
    if (mode === "sell") {
      if (soldAmountCny === "") {
        nextErrors.soldAmountCny = "请填写人民币实际回收金额。";
      } else if (Number(soldAmountCny) < 0) {
        nextErrors.soldAmountCny = "金额不能为负数。";
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: mode === "sell"
          ? JSON.stringify({
              soldAmountCny: Number(soldAmountCny),
              soldDate: soldDate || null,
              soldChannel: soldChannel || null
            })
          : undefined
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setErrors({ submit: body?.error ?? "操作失败，请稍后再试。" });
        return;
      }
      onToast(mode === "sell" ? "已记录卖出" : mode === "return" ? "已标记归还" : "已结束访问权");
      onClose();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{platformDisplayLabel(ownership.platform)}{ownership.editionName ? ` · ${ownership.editionName}` : ""}</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <div className="asset-drawer-form">
          {mode === "sell" ? (
            <div className="form-section">
              <h3 className="section-title">卖出信息</h3>
              <label className="field">
                <span>人民币实际回收金额 *</span>
                <input className="input" value={soldAmountCny} onChange={(e) => setSoldAmountCny(e.target.value)} inputMode="decimal" placeholder="例如：200" />
                {errors.soldAmountCny && <em className="field-error">{errors.soldAmountCny}</em>}
              </label>
              <div className="field">
                <span>卖出日期</span>
                <DatePicker name="soldDate" value={soldDate} onChange={setSoldDate} />
              </div>
              <label className="field">
                <span>卖出渠道</span>
                <input className="input" value={soldChannel} onChange={(e) => setSoldChannel(e.target.value)} placeholder="闲鱼 / 线下 / 回收平台…" />
              </label>
            </div>
          ) : (
            <p className="game-detail-confirm-text">
              {mode === "return"
                ? "确认将该借用版本标记为已归还？归还后该版本不再计入当前持有。"
                : "确认结束该订阅版本的访问权？到期或离库后版本将标记为已失去访问权。"}
            </p>
          )}
          {errors.submit && <p className="form-error">{errors.submit}</p>}
        </div>
        <footer className="record-drawer-footer">
          <button className="btn secondary" type="button" onClick={onClose}>取消</button>
          <button className="btn primary" type="button" disabled={saving} onClick={submit}>
            {saving ? "处理中…" : mode === "sell" ? "确认卖出" : "确认"}
          </button>
        </footer>
      </aside>
    </div>
  );
}
