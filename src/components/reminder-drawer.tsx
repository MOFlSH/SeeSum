"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import type { FormEvent } from "react";
import { useState } from "react";
import { CustomSelect } from "@/components/custom-select";
import { DatePicker, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { parseReminderDate } from "@/lib/reminder-input";
import type { ReminderAssetOption, ReminderManagementRecord } from "@/lib/reminder-types";

type Props = {
  reminder: ReminderManagementRecord | null;
  assets: ReminderAssetOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
};

export function ReminderDrawer({ reminder, assets, onClose, onSaved }: Props) {
  const isEdit = Boolean(reminder);
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [date, setDate] = useState(reminder?.date ? new Date(reminder.date).toISOString().slice(0, 10) : todayDate());
  const [assetId, setAssetId] = useState(reminder?.asset ? reminder.assetId ?? "" : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  function closeDrawer() {
    if (!saving) onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const nextTitle = title.trim();
    if (!nextTitle) {
      setError("请填写提醒标题。");
      return;
    }
    if (nextTitle.length > 200) {
      setError("提醒标题不能超过 200 个字符。");
      return;
    }
    if (!parseReminderDate(date)) {
      setError("请选择有效的提醒日期。");
      return;
    }

    setError("");
    setSaving(true);
    try {
      const response = await fetch(isEdit ? `/api/reminders/${reminder?.id}` : "/api/reminders", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: nextTitle, date, assetId: assetId || null })
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: unknown } | null;
        setError(typeof body?.error === "string" ? body.error : "保存失败，请稍后再试。");
        return;
      }
      onSaved(isEdit ? "提醒已更新。" : "提醒已创建。");
      onClose();
    } catch {
      setError("网络异常，未能保存提醒，请重试。");
    } finally {
      setSaving(false);
    }
  }

  const assetOptions = [
    { value: "", label: "不关联资产" },
    ...assets.map((asset) => ({ value: asset.id, label: asset.name }))
  ];

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside ref={dialogRef} className="record-drawer-panel reminder-drawer-panel" role="dialog" aria-modal="true" aria-label={isEdit ? "编辑提醒" : "新建提醒"}>
        <header className="record-drawer-head">
          <div>
            <h2>{isEdit ? "编辑提醒" : "新建提醒"}</h2>
            <p>{isEdit ? "更新标题、日期或关联资产。" : "记录一个需要稍后处理的事项。"}</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <form className="asset-drawer-form reminder-drawer-form" id="reminder-form" onSubmit={submit}>
          <div className="form-section">
            <h3 className="section-title"><Icon name="notification-3" size="card" />提醒内容</h3>
            <label className="field">
              <span>标题 *</span>
              <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：整理相机配件" data-dialog-autofocus maxLength={200} />
            </label>
            <div className="form-grid two">
              <div className="field">
                <span>提醒日期 *</span>
                <DatePicker name="date" value={date} onChange={setDate} required />
              </div>
              <div className="field">
                <span>关联资产</span>
                <CustomSelect name="assetId" value={assetId} onChange={setAssetId} options={assetOptions} placeholder="不关联资产" ariaLabel="关联资产" />
              </div>
            </div>
            {isEdit && reminder?.assetId && !reminder.asset && <p className="form-hint">原关联资产已删除，保存后会清除关联。</p>}
            {error && <p className="record-error" role="alert">{error}</p>}
          </div>
        </form>
        <footer className="record-drawer-footer">
          <button className="btn" type="button" disabled={saving} onClick={closeDrawer}>取消</button>
          <button className="btn primary" type="submit" form="reminder-form" disabled={saving}>{saving ? "保存中…" : isEdit ? "保存修改" : "创建提醒"}</button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
