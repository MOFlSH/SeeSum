"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import type { GameAddOnDTO } from "@/lib/games/types";

const ADD_ON_TYPE_OPTIONS = [
  { value: "", label: "未分类" },
  { value: "DLC", label: "DLC" },
  { value: "SeasonPass", label: "季票" },
  { value: "Expansion", label: "扩展内容" },
  { value: "Upgrade", label: "升级包" },
  { value: "InGamePurchase", label: "内购" },
  { value: "PhysicalBonus", label: "实体限定" },
  { value: "Other", label: "其他" }
];

export function GameAddOnDrawer({
  gameId,
  ownershipId,
  addOn,
  onClose,
  onToast
}: {
  gameId: string;
  ownershipId: string;
  addOn?: GameAddOnDTO | null;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const router = useRouter();
  const isEdit = Boolean(addOn);
  const [purchaseDate, setPurchaseDate] = useState(addOn ? (addOn.purchaseDate ? isoDate(addOn.purchaseDate) : "") : todayDate());
  const [type, setType] = useState(addOn?.type ?? "");
  const [includeInCost, setIncludeInCost] = useState(addOn?.includeInCost ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const endpoint = isEdit
    ? `/api/games/${gameId}/ownerships/${ownershipId}/addons/${addOn?.id}`
    : `/api/games/${gameId}/ownerships/${ownershipId}/addons`;

  function closeDrawer() {
    if (!saving) onClose();
  }

  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextErrors: Record<string, string> = {};
    if (!String(data.get("name") ?? "").trim()) nextErrors.name = "请填写追加消费名称。";
    const paidAmountCny = Number(data.get("paidAmountCny"));
    if (Number.isNaN(paidAmountCny) || paidAmountCny < 0) {
      nextErrors.paidAmountCny = "人民币实际支付金额必须是大于等于 0 的数字。";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const originalAmount = data.get("originalAmount") ? Number(data.get("originalAmount")) : null;
    const payload = {
      name: String(data.get("name") ?? "").trim(),
      type: type || null,
      originalAmount: originalAmount != null && !Number.isNaN(originalAmount) ? originalAmount : null,
      originalCurrency: String(data.get("originalCurrency") ?? "") || null,
      paidAmountCny,
      purchaseDate: purchaseDate || null,
      purchaseChannel: String(data.get("purchaseChannel") ?? "") || null,
      orderNumber: String(data.get("orderNumber") ?? "") || null,
      includeInCost,
      description: String(data.get("description") ?? "") || null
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
      onToast(isEdit ? "追加消费已更新" : "追加消费已记录");
      onClose();
      router.refresh();
    } catch {
      setErrors({ submit: "网络异常，未能保存追加消费，请重试。" });
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside ref={dialogRef} className="record-drawer-panel" role="dialog" aria-modal="true" aria-label="追加消费">
        <header className="record-drawer-head">
          <div>
            <h2>{isEdit ? "编辑追加消费" : "记录追加消费"}</h2>
            <p>DLC / 季票 / 扩展包 / 升级包 / 内购等</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <form className="asset-drawer-form" id="game-addon-form" onSubmit={submit} style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          <div className="form-section">
            <h3 className="section-title">内容信息</h3>
            <label className="field">
              <span>名称 *</span>
              <input className="input" name="name" defaultValue={addOn?.name ?? ""} placeholder="例如：季票 / 新地图扩展包" data-dialog-autofocus />
              {errors.name && <em className="field-error">{errors.name}</em>}
            </label>
            <div className="form-grid two">
              <div className="field">
                <span>类型</span>
                <CustomSelect name="type" value={type} onChange={(v) => setType(v as typeof type)} options={ADD_ON_TYPE_OPTIONS} placeholder="未分类" />
              </div>
              <label className="field">
                <span>购买渠道</span>
                <input className="input" name="purchaseChannel" defaultValue={addOn?.purchaseChannel ?? ""} />
              </label>
            </div>
            <label className="field">
              <span>说明</span>
              <textarea className="textarea" name="description" defaultValue={addOn?.description ?? ""} rows={2} />
            </label>
          </div>

          <div className="form-section">
            <h3 className="section-title">金额与日期</h3>
            <div className="form-grid two">
              <label className="field">
                <span>原币金额</span>
                <input className="input" name="originalAmount" defaultValue={addOn?.originalAmount != null ? String(addOn.originalAmount) : ""} inputMode="decimal" />
              </label>
              <label className="field">
                <span>原币币种</span>
                <input className="input" name="originalCurrency" defaultValue={addOn?.originalCurrency ?? ""} placeholder="CNY / USD / JPY" maxLength={3} />
              </label>
            </div>
            <label className="field">
              <span>人民币实际支付金额 *</span>
              <input className="input" name="paidAmountCny" defaultValue={addOn?.paidAmountCny != null ? String(addOn.paidAmountCny) : ""} inputMode="decimal" />
              {errors.paidAmountCny && <em className="field-error">{errors.paidAmountCny}</em>}
            </label>
            <div className="form-grid two">
              <div className="field">
                <span>购买日期</span>
                <DatePicker name="purchaseDate" value={purchaseDate} onChange={setPurchaseDate} />
              </div>
              <label className="field">
                <span>订单号</span>
                <input className="input" name="orderNumber" defaultValue={addOn?.orderNumber ?? ""} />
              </label>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={includeInCost} onChange={(e) => setIncludeInCost(e.target.checked)} />
              <span>计入游戏成本</span>
            </label>
          </div>
          {errors.submit && <p className="form-error">{errors.submit}</p>}
        </form>
        <footer className="record-drawer-footer">
          <button className="btn" type="button" disabled={saving} onClick={closeDrawer}>取消</button>
          <button className="btn primary" type="submit" form="game-addon-form" disabled={saving}>
            {saving ? "保存中…" : isEdit ? "保存修改" : "记录"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
