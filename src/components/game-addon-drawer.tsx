"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { gameAddOnTypeLabel } from "@/lib/format";
import type { GameAddOn } from "@/lib/types";

const ADDON_TYPES = ["DLC", "SeasonPass", "Expansion", "Upgrade", "InGamePurchase", "PhysicalBonus", "Other"];

type DrawerProps = {
  gameId: string;
  gameTitle: string;
  initial?: GameAddOn | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
};

export function GameAddOnDrawer({ gameId, gameTitle, initial, onClose, onSaved }: DrawerProps) {
  const router = useRouter();
  const isEdit = Boolean(initial);
  const [type, setType] = useState(initial?.type ?? "DLC");
  const [amount, setAmount] = useState(String(initial?.amount ?? ""));
  const [purchaseDate, setPurchaseDate] = useState(isoDate(initial?.purchaseDate) || todayDate());
  const [includeInCost, setIncludeInCost] = useState(initial ? initial.includeInCost : true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const title = `${isEdit ? "编辑" : "添加"}追加内容`;
  const formId = `game-addon-form-${gameId}`;
  const endpoint = isEdit ? `/api/games/${gameId}/addons/${initial?.id}` : `/api/games/${gameId}/addons`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextErrors: Record<string, string> = {};
    const amountValue = Number(amount || 0);

    if (!String(data.get("name") ?? "").trim()) nextErrors.name = "请输入名称。";
    if (!purchaseDate) nextErrors.purchaseDate = "请选择购买日期。";
    if (!amount.trim()) nextErrors.amount = "请输入金额。";
    if (Number.isNaN(amountValue) || amountValue < 0) nextErrors.amount = "请输入有效金额。";

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload = {
      type,
      name: data.get("name"),
      amount: amountValue,
      purchaseDate,
      purchaseChannel: data.get("purchaseChannel"),
      orderNumber: data.get("orderNumber"),
      includeInCost,
      description: data.get("description")
    };

    setSaving(true);
    const res = await fetch(endpoint, {
      method: isEdit ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    setSaving(false);
    if (!res.ok) {
      setErrors({ submit: "保存失败，请稍后再试。" });
      return;
    }
    onSaved?.("追加内容已保存");
    onClose();
    router.refresh();
  }

  return (
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{gameTitle}</p>
          </div>
          <button className="record-icon-btn" onClick={onClose} type="button" aria-label="关闭">
            <Icon name="close" size="card" />
          </button>
        </header>

        <form className="asset-drawer-form" id={formId} onSubmit={submit} style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="price-tag-3" size="card" />
              基础配置
            </h3>
            <div className="form-grid">
              <div className="field full">
                <label>类型</label>
                <div className="addon-chip-grid" role="radiogroup" aria-label="追加内容类型">
                  {ADDON_TYPES.map((item) => (
                    <button
                      className={`addon-chip ${type === item ? "active" : ""}`}
                      key={item}
                      onClick={() => setType(item)}
                      type="button"
                      role="radio"
                      aria-checked={type === item}
                    >
                      {gameAddOnTypeLabel[item] ?? item}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field full">
                <label>名称</label>
                <input className="input" name="name" required defaultValue={initial?.name ?? ""} placeholder="例如 资料片、季票、皮肤包" />
                {errors.name && <span className="record-error">{errors.name}</span>}
              </div>
              <div className="field">
                <label>金额</label>
                <div className="record-money-input">
                  <span>¥</span>
                  <input name="amount" type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
                <span className="field-hint">支持小数，保存后会更新游戏总投入成本。</span>
                {errors.amount && <span className="record-error">{errors.amount}</span>}
              </div>
              <div className="field full">
                <div className="seesum-switch-container full">
                  <div className="seesum-switch-info">
                    <span className="seesum-switch-title">计入游戏总投入成本</span>
                    <span className="seesum-switch-desc">开启后，该金额会计入游戏总成本与每小时成本计算。</span>
                  </div>
                  <label className="seesum-switch">
                    <input checked={includeInCost} onChange={(e) => setIncludeInCost(e.target.checked)} type="checkbox" />
                    <span className="seesum-switch-slider"></span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="form-section">
            <h3 className="section-title">
              <Icon name="file-list-3" size="card" />
              购买明细
            </h3>
            <div className="form-grid">
              <DatePicker
                error={errors.purchaseDate}
                label="购买日期"
                name="purchaseDate"
                onChange={setPurchaseDate}
                value={purchaseDate}
              />
              <div className="field">
                <label>购买渠道</label>
                <input className="input" name="purchaseChannel" defaultValue={initial?.purchaseChannel ?? ""} placeholder="例如 Steam、PlayStation Store" />
              </div>
              <div className="field">
                <label>订单号</label>
                <input className="input" name="orderNumber" defaultValue={initial?.orderNumber ?? ""} />
              </div>
              <div className="field full">
                <label>说明</label>
                <textarea className="textarea" name="description" defaultValue={initial?.description ?? ""} placeholder="补充记录内容、版本或使用感受" />
              </div>
            </div>
          </div>

          {errors.submit && <span className="record-error full">{errors.submit}</span>}
        </form>

        <footer className="record-drawer-footer">
          <button className="btn secondary" onClick={onClose} type="button">取消</button>
          <button className="btn" disabled={saving} form={formId} type="submit">{saving ? "保存中" : "保存"}</button>
        </footer>
      </aside>
    </div>
  );
}

export function GameAddOnControls({ gameId, gameTitle, addOn }: { gameId: string; gameTitle: string; addOn: GameAddOn }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!confirm("删除这条追加内容？")) return;
    setBusy(true);
    const res = await fetch(`/api/games/${gameId}/addons/${addOn.id}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) {
      setToast("追加内容已删除");
      router.refresh();
      window.setTimeout(() => setToast(""), 1800);
    }
  }

  return (
    <>
      <div className="record-inline-actions">
        <button onClick={() => setEditing(true)} type="button">编辑</button>
        <button className="danger" disabled={busy} onClick={remove} type="button">删除</button>
      </div>
      {editing && (
        <GameAddOnDrawer
          gameId={gameId}
          gameTitle={gameTitle}
          initial={addOn}
          onClose={() => setEditing(false)}
          onSaved={(message) => { setToast(message); window.setTimeout(() => setToast(""), 1800); }}
        />
      )}
      {toast && <div className="asset-toast">{toast}</div>}
    </>
  );
}

export function AddGameAddOnButton({ gameId, gameTitle }: { gameId: string; gameTitle: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn btn-compact" onClick={() => setOpen(true)} type="button">
        <Icon name="add" size="tag" />添加追加内容
      </button>
      {open && (
        <GameAddOnDrawer
          gameId={gameId}
          gameTitle={gameTitle}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
