"use client";

import { useCallback, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { ViewportPortal } from "@/components/viewport-portal";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { useFormDirty } from "@/components/use-form-dirty";
import { lifecycleDateField, lifecycleDateLabels, signedDaysBetween } from "@/lib/date";
import type { Asset } from "@/lib/types";

type TerminalStatus = "RETIRED" | "SOLD" | "LOST";

type Props = {
  asset: Asset;
  status: TerminalStatus;
  onClose: () => void;
  onSaved: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

const statusCopy: Record<TerminalStatus, { title: string; description: string; confirm: string }> = {
  RETIRED: { title: "设为已退役", description: "记录退役日期后，日均成本会按实际持有期固定下来。", confirm: "保存退役" },
  SOLD: { title: "记录卖出", description: "卖出日期决定持有期结束；卖出价格可以是 0。", confirm: "保存卖出" },
  LOST: { title: "记录丢失", description: "记录丢失日期后，日均成本会按实际持有期固定下来。", confirm: "保存丢失" }
};

export function AssetStatusDrawer({ asset, status, onClose, onSaved, returnFocusRef }: Props) {
  const copy = statusCopy[status];
  const field = lifecycleDateField(status)!;
  const sameStatus = asset.status === status;
  const existingDate = sameStatus
    ? status === "RETIRED" ? asset.retiredDate : status === "SOLD" ? asset.soldDate : asset.lostDate
    : null;
  const [date, setDate] = useState(isoDate(existingDate) || todayDate());
  const [soldPrice, setSoldPrice] = useState(sameStatus && status === "SOLD" ? String(asset.soldPrice ?? "") : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const isDirty = useFormDirty(formRef);

  const requestClose = useCallback(() => {
    if (saving) return;
    if (confirmClose) {
      setConfirmClose(false);
      return;
    }
    if (isDirty()) {
      setConfirmClose(true);
      return;
    }
    onClose();
  }, [confirmClose, isDirty, onClose, saving]);

  const dialogRef = useDialogFocus<HTMLElement>({ onClose: requestClose, returnFocus: returnFocusRef });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!date) {
      setError(`请补充${lifecycleDateLabels[status]}`);
      return;
    }
    if (asset.purchaseDate && (signedDaysBetween(asset.purchaseDate, date) ?? 0) < 0) {
      setError("结束日期不能早于购买日期");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "status",
          status,
          [field]: date,
          ...(status === "SOLD" ? { soldPrice: soldPrice.trim() === "" ? null : Number(soldPrice) } : {})
        })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "保存失败，请重试");
      }
      onSaved();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div
      className="record-drawer-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}
    >
      <aside ref={dialogRef} className="record-drawer-panel status-drawer-panel" role="dialog" aria-modal="true" aria-label={copy.title}>
        <header className="record-drawer-head">
          <div>
            <h2>{copy.title}</h2>
            <p>{asset.name}</p>
          </div>
          <button className="record-icon-btn" onClick={requestClose} type="button" aria-label="关闭">
            <Icon name="close" size="card" />
          </button>
        </header>

        <form ref={formRef} id="asset-status-form" className="asset-drawer-form" onSubmit={submit}>
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="history" size="card" />
              变动记录
            </h3>
            <p className="status-drawer-note">{copy.description}</p>
            <div className="form-grid">
              <div className="field full">
                <DatePicker label={lifecycleDateLabels[status]} name={field} value={date} onChange={setDate} error={error && !date ? error : undefined} autoFocus />
              </div>
              {status === "SOLD" && (
                <div className="field full">
                  <label htmlFor="asset-status-sold-price">卖出价格</label>
                  <input
                    id="asset-status-sold-price"
                    className="input"
                    name="soldPrice"
                    type="number"
                    min="0"
                    step="0.01"
                    value={soldPrice}
                    onChange={(event) => setSoldPrice(event.target.value)}
                    placeholder="可以是 0"
                  />
                  <span className="field-hint">0 是合法价格；留空表示未记录。</span>
                </div>
              )}
            </div>
            {error && <span className="record-error" role="alert">{error}</span>}
          </div>
        </form>

        <footer className="record-drawer-footer">
          <button className="btn secondary" disabled={saving} onClick={requestClose} type="button">取消</button>
          <button className="btn" disabled={saving} form="asset-status-form" type="submit">
            {saving ? "保存中" : copy.confirm}
          </button>
        </footer>
      </aside>
      {confirmClose && <UnsavedChangesDialog onKeepEditing={() => setConfirmClose(false)} onDiscard={onClose} />}
    </div>
  </ViewportPortal>;
}