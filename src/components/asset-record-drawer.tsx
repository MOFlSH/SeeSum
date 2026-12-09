"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { FormEvent, useCallback, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { useRouter } from "next/navigation";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { useFormDirty } from "@/components/use-form-dirty";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import type { AddOn, MaintenanceRecord } from "@/lib/types";

type RecordMode = "maintenance" | "addon";

const maintenanceTypes = ["维修", "清洁", "更换配件", "升级", "保养", "检测", "其它"];
const addonTypes = ["配件", "耗材", "保护", "延保", "升级", "收纳", "服务", "其它"];

type DrawerProps = {
  assetId: string;
  assetName: string;
  mode: RecordMode;
  initial?: MaintenanceRecord | AddOn | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export function AssetRecordDrawer({ assetId, assetName, mode, initial, onClose, onSaved, returnFocusRef }: DrawerProps) {
  const router = useRouter();
  const isEdit = Boolean(initial);
  const isMaintenance = mode === "maintenance";
  const maintenance = isMaintenance ? initial as MaintenanceRecord | null | undefined : null;
  const addon = !isMaintenance ? initial as AddOn | null | undefined : null;
  const [type, setType] = useState(isMaintenance ? maintenance?.type ?? "维修" : addon?.type ?? "配件");
  const [cost, setCost] = useState(String(isMaintenance ? maintenance?.cost ?? 0 : addon?.amount ?? ""));
  const [recordDate, setRecordDate] = useState(isMaintenance ? isoDate(maintenance?.date) || todayDate() : isoDate(addon?.purchaseDate) || todayDate());
  const [includeInCost, setIncludeInCost] = useState(() => {
    if (isMaintenance) return maintenance ? maintenance.includeInCost : false;
    return addon ? addon.includeInCost : true;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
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

  const title = isMaintenance ? `${isEdit ? "编辑" : "添加"}维护记录` : `${isEdit ? "编辑" : "添加"}附加项`;
  const subtitle = assetName;
  const formId = `asset-${mode}-form`;
  const chips = isMaintenance ? maintenanceTypes : addonTypes;

  const endpoint = useMemo(() => {
    if (isMaintenance) return isEdit ? `/api/assets/${assetId}/maintenance/${maintenance?.id}` : `/api/assets/${assetId}/maintenance`;
    return isEdit ? `/api/assets/${assetId}/addons/${addon?.id}` : `/api/assets/${assetId}/addons`;
  }, [addon?.id, assetId, isEdit, isMaintenance, maintenance?.id]);

  function onCostChange(value: string) {
    setCost(value);
    if (!isEdit && Number(value) > 0) setIncludeInCost(true);
    if (!isEdit && Number(value || 0) <= 0 && isMaintenance) setIncludeInCost(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const nextErrors: Record<string, string> = {};
    const amount = Number(cost || 0);
    if (!type) nextErrors.type = "请选择类型。";
    if (isMaintenance) {
      if (!recordDate) nextErrors.date = "请选择维护日期。";
    } else {
      if (!String(data.get("name") ?? "").trim()) nextErrors.name = "请输入附加项名称。";
      if (!recordDate) nextErrors.purchaseDate = "请选择购买日期。";
      if (!cost.trim()) nextErrors.amount = "请输入金额。";
      if (Number.isNaN(amount)) nextErrors.amount = "请输入有效金额。";
    }
    if (Number.isNaN(amount) || amount < 0) nextErrors.cost = isMaintenance ? "费用不能为负数。" : "金额不能为负数。";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload = isMaintenance ? {
      type,
      date: recordDate,
      cost: amount,
      includeInCost,
      provider: data.get("provider"),
      description: data.get("description")
    } : {
      type,
      name: data.get("name"),
      amount,
      purchaseDate: recordDate,
      purchaseChannel: data.get("purchaseChannel"),
      orderNumber: data.get("orderNumber"),
      includeInCost,
      description: data.get("description")
    };

    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: isEdit ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const error = await res.json().catch(() => null);
        throw new Error(error?.error ?? "保存失败，请稍后再试。");
      }
      onSaved?.(isMaintenance ? "维护记录已保存" : "附加项已保存");
      onClose();
      router.refresh();
    } catch (error) {
      setErrors({ submit: error instanceof TypeError ? "网络连接失败，请检查后重试。" : error instanceof Error ? error.message : "保存失败，请稍后再试。" });
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div
      className="record-drawer-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}
    >
      <aside ref={dialogRef} className="record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="record-icon-btn" onClick={requestClose} type="button" aria-label="关闭">
            <Icon name="close" size="card" />
          </button>
        </header>

        <form ref={formRef} className="asset-drawer-form" id={formId} onSubmit={submit} style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          {/* 类型按钮和开关不是原生表单控件，补 hidden input 让未保存检测覆盖它们。 */}
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="includeInCost" value={includeInCost ? "true" : "false"} />
          {isMaintenance ? (
            <>
              {/* Group 1: 维护配置 */}
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="tools" size="card" />
                  维护配置
                </h3>
                <div className="form-grid">
                  <div className="field full">
                    <label id={`${formId}-type`}>维护类型</label>
                    <div className="addon-chip-grid" role="radiogroup" aria-labelledby={`${formId}-type`}>
                      {chips.map((item) => (
                        <button className={`addon-chip ${type === item ? "active" : ""}`} key={item} onClick={() => setType(item)} type="button" role="radio" aria-checked={type === item}>
                          {item}
                        </button>
                      ))}
                    </div>
                    {errors.type && <span className="record-error">{errors.type}</span>}
                  </div>
                  <div className="field">
                    <label htmlFor={`${formId}-cost`}>费用</label>
                    <div className="record-money-input">
                      <span aria-hidden="true">¥</span>
                      <input id={`${formId}-cost`} name="cost" type="number" step="0.01" min="0" value={cost} onChange={(event) => onCostChange(event.target.value)} data-dialog-autofocus />
                    </div>
                    <span className="field-hint">支持小数，保存后会更新资产总投入成本。</span>
                    {errors.cost && <span className="record-error">{errors.cost}</span>}
                  </div>
                  <div className="field full">
                    <div className="seesum-switch-container full">
                      <div className="seesum-switch-info">
                        <span className="seesum-switch-title">计入资产总投入成本</span>
                        <span className="seesum-switch-desc">开启后，该金额会计入资产总成本与日均成本计算。</span>
                      </div>
                      <label className="seesum-switch">
                        <input aria-label="计入资产总投入成本" checked={includeInCost} onChange={(event) => setIncludeInCost(event.target.checked)} type="checkbox" />
                        <span className="seesum-switch-slider" aria-hidden="true"></span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Group 2: 维护明细 */}
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="file-list-3" size="card" />
                  维护明细
                </h3>
                <div className="form-grid">
                  <DatePicker
                    error={errors.date}
                    label="维护日期"
                    name="date"
                    onChange={setRecordDate}
                    value={recordDate}
                  />
                  <div className="field">
                    <label htmlFor={`${formId}-provider`}>服务商 / 地点</label>
                    <input id={`${formId}-provider`} className="input" name="provider" defaultValue={maintenance?.provider ?? ""} placeholder="例如 Apple Store / 家中" />
                  </div>
                  <div className="field full">
                    <label htmlFor={`${formId}-description`}>说明</label>
                    <textarea id={`${formId}-description`} className="textarea" name="description" defaultValue={maintenance?.description ?? ""} placeholder="补充记录背景、处理结果或使用感受" />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Group 1: 基础配置 */}
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="price-tag-3" size="card" />
                  基础配置
                </h3>
                <div className="form-grid">
                  <div className="field full">
                    <label id={`${formId}-type`}>附加项类型</label>
                    <div className="addon-chip-grid" role="radiogroup" aria-labelledby={`${formId}-type`}>
                      {chips.map((item) => (
                        <button className={`addon-chip ${type === item ? "active" : ""}`} key={item} onClick={() => setType(item)} type="button" role="radio" aria-checked={type === item}>
                          {item}
                        </button>
                      ))}
                    </div>
                    {errors.type && <span className="record-error">{errors.type}</span>}
                  </div>
                  <div className="field full">
                    <label htmlFor={`${formId}-name`}>名称</label>
                    <input id={`${formId}-name`} className="input" name="name" defaultValue={addon?.name ?? ""} placeholder="例如 MagSafe 保护套" data-dialog-autofocus />
                    {errors.name && <span className="record-error">{errors.name}</span>}
                  </div>
                </div>
              </div>

              {/* Group 2: 采购财务 */}
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="money-cny-box" size="card" />
                  采购财务
                </h3>
                <div className="form-grid">
                  <DatePicker
                    error={errors.purchaseDate}
                    label="购买日期"
                    name="purchaseDate"
                    onChange={setRecordDate}
                    value={recordDate}
                  />
                  <div className="field">
                    <label htmlFor={`${formId}-amount`}>金额</label>
                    <div className="record-money-input">
                      <span aria-hidden="true">¥</span>
                      <input id={`${formId}-amount`} name="amount" type="number" step="0.01" min="0" value={cost} onChange={(event) => onCostChange(event.target.value)} />
                    </div>
                    <span className="field-hint">支持小数，保存后会更新资产总投入成本。</span>
                    {errors.amount && <span className="record-error">{errors.amount}</span>}
                  </div>
                  <div className="field full">
                    <div className="seesum-switch-container full">
                      <div className="seesum-switch-info">
                        <span className="seesum-switch-title">计入资产总投入成本</span>
                        <span className="seesum-switch-desc">开启后，该金额会计入资产总成本与日均成本计算。</span>
                      </div>
                      <label className="seesum-switch">
                        <input aria-label="计入资产总投入成本" checked={includeInCost} onChange={(event) => setIncludeInCost(event.target.checked)} type="checkbox" />
                        <span className="seesum-switch-slider" aria-hidden="true"></span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Group 3: 购买详情 */}
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="shopping-cart-2" size="card" />
                  购买详情
                </h3>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor={`${formId}-channel`}>购买渠道</label>
                    <input id={`${formId}-channel`} className="input" name="purchaseChannel" defaultValue={addon?.purchaseChannel ?? ""} placeholder="例如 Apple Store" />
                  </div>
                  <div className="field">
                    <label htmlFor={`${formId}-order`}>订单号</label>
                    <input id={`${formId}-order`} className="input" name="orderNumber" defaultValue={addon?.orderNumber ?? ""} />
                  </div>
                </div>
              </div>

              {/* Group 4: 备注说明 */}
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="chat-3" size="card" />
                  备注说明
                </h3>
                <div className="form-grid">
                  <div className="field full">
                    <label htmlFor={`${formId}-description`}>说明</label>
                    <textarea id={`${formId}-description`} className="textarea" name="description" defaultValue={addon?.description ?? ""} placeholder="补充记录背景、处理结果或使用感受" />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Group 5: 附件 */}
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="attachment-2" size="card" />
              相关附件
            </h3>
            <div className="record-upload-placeholder full" style={{ opacity: 0.6, cursor: "not-allowed", backgroundColor: "#fbfcf7", borderStyle: "dashed" }}>
              <Icon name="attachment-2" size="card" />
              <div>
                <strong>附件上传 (后续开放)</strong>
                <span className="field-hint" style={{ marginTop: 2 }}>附件上传将在后续版本开放，可用于关联发票、订单截图或图片。</span>
              </div>
            </div>
          </div>

          {errors.submit && <span className="record-error full" role="alert">{errors.submit}</span>}
        </form>

        <footer className="record-drawer-footer">
          <button className="btn secondary" disabled={saving} onClick={requestClose} type="button">取消</button>
          <button className="btn" disabled={saving} form={formId} type="submit">{saving ? "保存中" : isMaintenance ? "保存记录" : "保存附加项"}</button>
        </footer>
      </aside>
      {confirmClose && <UnsavedChangesDialog onKeepEditing={() => setConfirmClose(false)} onDiscard={onClose} />}
    </div>
  </ViewportPortal>;
}

export function AssetRecordControls({ assetId, assetName, mode, record }: { assetId: string; assetName: string; mode: RecordMode; record: MaintenanceRecord | AddOn }) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const endpoint = mode === "maintenance" ? `/api/assets/${assetId}/maintenance/${record.id}` : `/api/assets/${assetId}/addons/${record.id}`;
  const label = mode === "maintenance" ? "维护记录" : "附加项";

  async function remove() {
    setConfirmOpen(false);
    setBusy(true);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      if (!res.ok) throw new Error(`删除${label}失败，请重试`);
      setToast(`${label}已删除`);
      router.refresh();
    } catch (error) {
      setToast(error instanceof Error ? error.message : `删除${label}失败，请重试`);
    } finally {
      setBusy(false);
      window.setTimeout(() => setToast(""), 2600);
    }
  }

  return (
    <>
      <div className="record-inline-actions">
        <button ref={triggerRef} onClick={() => setEditing(true)} type="button">编辑</button>
        <button className="danger" disabled={busy} onClick={() => setConfirmOpen(true)} type="button">删除</button>
      </div>
      {editing && <AssetRecordDrawer assetId={assetId} assetName={assetName} mode={mode} initial={record} returnFocusRef={triggerRef} onClose={() => setEditing(false)} onSaved={(message) => { setToast(message); window.setTimeout(() => setToast(""), 1800); }} />}
      {confirmOpen && (
        <div className="confirm-dialog-backdrop" onMouseDown={() => !busy && setConfirmOpen(false)}>
          <section className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true" aria-label={`确认删除${label}`}>
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">Delete</span>
              <h2>删除这条{label}？</h2>
              <p>删除后无法恢复，资产的总投入成本会同步重新计算。</p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" disabled={busy} onClick={() => setConfirmOpen(false)} type="button">取消</button>
              <button className="btn danger" disabled={busy} onClick={remove} type="button">{busy ? "处理中" : "删除"}</button>
            </div>
          </section>
        </div>
      )}
      {toast && <div className="asset-toast" role="status">{toast}</div>}
    </>
  );
}

export function AddRecordButton({ assetId, assetName, mode }: { assetId: string; assetName: string; mode: RecordMode }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={triggerRef} className="btn btn-compact" onClick={() => setOpen(true)} type="button">
        <Icon name="add" size="tag" />添加{mode === "addon" ? "附加项" : "维护记录"}
      </button>
      {open && (
        <AssetRecordDrawer
          assetId={assetId}
          assetName={assetName}
          mode={mode}
          returnFocusRef={triggerRef}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
