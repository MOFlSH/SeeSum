"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ViewportPortal } from "@/components/viewport-portal";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { currency, dateText } from "@/lib/format";
import { addOnRefundedAmount } from "@/lib/games/cost";
import type { GameAddOnDTO, GameAddOnRefundDTO } from "@/lib/games/types";

export function GameAddOnRefundDrawer({ gameId, ownershipId, addOn, onClose, onToast }: {
  gameId: string; ownershipId: string; addOn: GameAddOnDTO; onClose: () => void; onToast: (message: string) => void;
}) {
  const router = useRouter();
  const refunded = addOnRefundedAmount(addOn);
  const remaining = Math.round((addOn.paidAmountCny - refunded) * 100) / 100;
  const [editing, setEditing] = useState<GameAddOnRefundDTO | null>(null);
  const [amount, setAmount] = useState(remaining > 0 ? String(remaining) : "");
  const [date, setDate] = useState(todayDate());
  const [endsAccess, setEndsAccess] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removed, setRemoved] = useState<GameAddOnRefundDTO[]>([]);
  const limit = Math.round((remaining + (editing?.amountCny ?? 0)) * 100) / 100;
  const effectiveEndsAccess = endsAccess ?? (Number(amount) >= limit && limit > 0);
  function closeDrawer() { if (!busy) onClose(); }
  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });
  const base = `/api/games/${gameId}/ownerships/${ownershipId}/addons/${addOn.id}/refunds`;

  function edit(row: GameAddOnRefundDTO | null) {
    setEditing(row); setAmount(row ? String(row.amountCny) : ""); setDate(row ? isoDate(row.refundedAt) : todayDate());
    setEndsAccess(row ? row.endsAccess : null); setNote(row?.note ?? ""); setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = amount.trim() ? Number(amount) : NaN;
    if (!Number.isFinite(value) || value <= 0 || value > limit || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) { setError(`请填写大于 0 且不超过 ${currency(limit)} 的退款金额，最多两位小数。`); return; }
    if (!date) { setError("请选择退款日期。"); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(editing ? `${base}/${editing.id}` : base, { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountCny: value, refundedAt: date, endsAccess: effectiveEndsAccess, note: note.trim() || null }) });
      if (!response.ok) { const body = await response.json().catch(() => null); setError(body?.error ?? "退款记录未能保存，请重试。"); return; }
      edit(null); onToast(editing ? "退款记录已更新" : "退款已记录，成本已更新"); router.refresh();
    } catch { setError("网络异常，未能保存退款，请重试。"); }
    finally { setBusy(false); }
  }

  async function removeOrRestore(row: GameAddOnRefundDTO, restore = false) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`${base}/${row.id}`, { method: restore ? "POST" : "DELETE", ...(restore ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) } : {}) });
      if (!response.ok) { const body = await response.json().catch(() => null); setError(body?.error ?? "操作失败，请重试。"); return; }
      setRemoved((items) => restore ? items.filter((item) => item.id !== row.id) : [...items, row]);
      if (editing?.id === row.id) edit(null);
      router.refresh();
    } catch { setError("网络异常，操作未完成，请重试。"); }
    finally { setBusy(false); }
  }

  const liveRefunds = addOn.refunds.filter((row) => !row.deletedAt && !removed.some((item) => item.id === row.id));
  return <ViewportPortal><div className="record-drawer-backdrop"><aside ref={dialogRef} className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label="退款记录">
    <header className="record-drawer-head"><div><h2>退款记录</h2><p>{addOn.name}</p></div><button className="record-icon-btn" type="button" aria-label="关闭" disabled={busy} onClick={closeDrawer}><Icon name="close" size="card" /></button></header>
    <form className="asset-drawer-form" id="game-addon-refund-form" onSubmit={submit}>
      <dl className="game-addon-cost-summary"><div><dt>原始付款</dt><dd>{currency(addOn.paidAmountCny)}</dd></div><div><dt>已退款</dt><dd>{currency(refunded)}</dd></div><div><dt>可退款</dt><dd>{currency(remaining)}</dd></div></dl>
      {!addOn.includeInCost && <p className="game-addon-field-hint">该内容未计入成本，退款也不参与总成本汇总。</p>}
      {liveRefunds.length > 0 && <div className="form-section"><h3 className="section-title">已记录的退款</h3><div className="game-addon-refund-history">{liveRefunds.map((row) => <div key={row.id} className="game-addon-refund-record" data-refund-id={row.id}><div><strong>{currency(row.amountCny)}</strong><span>{dateText(row.refundedAt)}{row.endsAccess ? " · 退款后失效" : ""}</span>{row.note && <p>{row.note}</p>}</div><div className="game-addon-row-actions"><button className="record-icon-btn" type="button" aria-label={`编辑退款：${dateText(row.refundedAt)}，${currency(row.amountCny)}`} title="编辑退款" disabled={busy} onClick={() => edit(row)}><Icon name="edit-line" size="tag" /></button><button className="record-icon-btn" type="button" aria-label={`移除退款：${dateText(row.refundedAt)}，${currency(row.amountCny)}`} title="移除退款" disabled={busy} onClick={() => removeOrRestore(row)}><Icon name="delete-bin-line" size="tag" /></button></div></div>)}</div></div>}
      {removed.map((row) => <div className="game-addon-undo" data-refund-id={row.id} key={row.id} role="status"><span>已移除 {currency(row.amountCny)} 退款记录</span><button className="btn small secondary" type="button" aria-label={`撤销移除退款：${dateText(row.refundedAt)}，${currency(row.amountCny)}`} disabled={busy} onClick={() => removeOrRestore(row, true)}>撤销</button></div>)}
      {(remaining > 0 || editing) ? <div className="form-section"><div className="game-addon-group-head"><h3>{editing ? "编辑退款" : "记录退款"}</h3>{editing && <button className="btn small secondary" type="button" disabled={busy} onClick={() => edit(null)}>取消编辑</button>}</div><div className="form-grid two"><label className="field"><span>退款金额 *</span><input className="input" name="refundAmountCny" value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder={`最多 ${currency(limit)}`} /></label><div className="field"><span>退款日期 *</span><DatePicker name="refundedAt" ariaLabel="退款日期" value={date} onChange={setDate} /></div></div><label className="check-field game-addon-cost-check"><input type="checkbox" checked={effectiveEndsAccess} onChange={(event) => setEndsAccess(event.target.checked)} /><span>退款后失去该内容的使用权</span></label><label className="field"><span>备注</span><textarea className="textarea" name="refundNote" value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={1000} placeholder="退款原因或渠道" /></label></div> : <p className="game-addon-source-note" role="status">该内容已全部退款，原始付款与退款记录均保留。</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
    <footer className="record-drawer-footer"><button className="btn secondary" type="button" disabled={busy} onClick={closeDrawer}>关闭</button>{(remaining > 0 || editing) && <button className="btn primary" type="submit" form="game-addon-refund-form" disabled={busy}>{busy ? "保存中…" : editing ? "保存修改" : "记录退款"}</button>}</footer>
  </aside></div></ViewportPortal>;
}
