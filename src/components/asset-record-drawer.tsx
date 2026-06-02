"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
};

export function AssetRecordDrawer({ assetId, assetName, mode, initial, onClose, onSaved }: DrawerProps) {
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

  const title = isMaintenance ? `${isEdit ? "编辑" : "添加"}维护记录` : `${isEdit ? "编辑" : "添加"}附加项`;
  const subtitle = `为 ${assetName} ${isEdit ? "更新" : "添加一条"}${isMaintenance ? "维护记录" : "附加项"}`;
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
    const res = await fetch(endpoint, {
      method: isEdit ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    setSaving(false);
    if (!res.ok) {
      setErrors({ submit: "保存失败，请稍后再试。" });
      return;
    }
    onSaved?.(isMaintenance ? "维护记录已保存" : "附加项已保存");
    onClose();
    router.refresh();
  }

  return (
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="record-icon-btn" onClick={onClose} type="button" aria-label="关闭">
            <Icon name="close" size="card" />
          </button>
        </header>

        <form className="record-form" id={formId} onSubmit={submit}>
          <div className="record-field full">
            <label>{isMaintenance ? "维护类型" : "附加项类型"}</label>
            <div className="record-chip-grid" role="radiogroup" aria-label={isMaintenance ? "维护类型" : "附加项类型"}>
              {chips.map((item) => (
                <button className={`record-chip ${type === item ? "active" : ""}`} key={item} onClick={() => setType(item)} type="button" role="radio" aria-checked={type === item}>
                  {item}
                </button>
              ))}
            </div>
            {errors.type && <span className="record-error">{errors.type}</span>}
          </div>

          {!isMaintenance && (
            <div className="record-field full">
              <label>名称</label>
              <input className="input" name="name" defaultValue={addon?.name ?? ""} placeholder="例如 MagSafe 保护套" />
              {errors.name && <span className="record-error">{errors.name}</span>}
            </div>
          )}

          <DatePicker
            error={errors.date ?? errors.purchaseDate}
            label={isMaintenance ? "维护日期" : "购买日期"}
            name={isMaintenance ? "date" : "purchaseDate"}
            onChange={setRecordDate}
            value={recordDate}
          />

          <div className="record-field">
            <label>{isMaintenance ? "费用" : "金额"}</label>
            <div className="record-money-input">
              <span>¥</span>
              <input name={isMaintenance ? "cost" : "amount"} type="number" step="0.01" min="0" value={cost} onChange={(event) => onCostChange(event.target.value)} />
            </div>
            {(errors.cost || errors.amount) && <span className="record-error">{errors.cost ?? errors.amount}</span>}
          </div>

          <label className="record-checkbox full">
            <input checked={includeInCost} onChange={(event) => setIncludeInCost(event.target.checked)} type="checkbox" />
            <span>{isMaintenance ? "计入资产总投入成本" : "计入该资产总投入成本"}</span>
          </label>

          {isMaintenance ? (
            <div className="record-field full">
              <label>服务商 / 地点</label>
              <input className="input" name="provider" defaultValue={maintenance?.provider ?? ""} placeholder="例如 Apple Store / 家中" />
            </div>
          ) : (
            <>
              <div className="record-field">
                <label>购买渠道</label>
                <input className="input" name="purchaseChannel" defaultValue={addon?.purchaseChannel ?? ""} placeholder="例如 Apple Store" />
              </div>
              <div className="record-field">
                <label>订单号</label>
                <input className="input" name="orderNumber" defaultValue={addon?.orderNumber ?? ""} />
              </div>
            </>
          )}

          <div className="record-field full">
            <label>说明</label>
            <textarea className="textarea" name="description" defaultValue={(isMaintenance ? maintenance?.description : addon?.description) ?? ""} placeholder="补充记录背景、处理结果或使用感受" />
          </div>

          <div className="record-upload-placeholder full">
            <Icon name="attachment-2" size="card" />
            <div>
              <strong>附件上传</strong>
              <span>入口已预留，后续可关联发票、维修单或图片。</span>
            </div>
          </div>

          {errors.submit && <span className="record-error full">{errors.submit}</span>}
        </form>

        <footer className="record-drawer-footer">
          <button className="btn secondary" onClick={onClose} type="button">取消</button>
          <button className="btn" disabled={saving} form={formId} type="submit">{saving ? "保存中" : isMaintenance ? "保存记录" : "保存附加项"}</button>
        </footer>
      </aside>
    </div>
  );
}

export function AssetRecordControls({ assetId, assetName, mode, record }: { assetId: string; assetName: string; mode: RecordMode; record: MaintenanceRecord | AddOn }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = mode === "maintenance" ? `/api/assets/${assetId}/maintenance/${record.id}` : `/api/assets/${assetId}/addons/${record.id}`;

  async function remove() {
    if (!confirm(mode === "maintenance" ? "删除这条维护记录？" : "删除这个附加项？")) return;
    setBusy(true);
    const res = await fetch(endpoint, { method: "DELETE" });
    setBusy(false);
    if (res.ok) {
      setToast(mode === "maintenance" ? "维护记录已删除" : "附加项已删除");
      router.refresh();
      window.setTimeout(() => setToast(""), 1800);
    }
  }

  return (
    <>
      <div className="record-inline-actions">
        <button onClick={() => setEditing(true)} type="button">编辑</button>
        <button disabled={busy} onClick={remove} type="button">删除</button>
      </div>
      {editing && <AssetRecordDrawer assetId={assetId} assetName={assetName} mode={mode} initial={record} onClose={() => setEditing(false)} onSaved={(message) => { setToast(message); window.setTimeout(() => setToast(""), 1800); }} />}
      {toast && <div className="asset-toast">{toast}</div>}
    </>
  );
}
