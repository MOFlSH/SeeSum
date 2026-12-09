"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { currency, dateText, gameAddOnTypeLabel } from "@/lib/format";
import { gameAddOnAcquisitionLabel, isNoChargeAddOn } from "@/lib/games/add-on-options";
import { addOnAccess } from "@/lib/games/add-on-access";
import { addOnRefundedAmount, ownershipCost } from "@/lib/games/cost";
import type { GameAddOnDTO, GameOwnershipDTO } from "@/lib/games/types";

export function GameAddOnList({ gameId, ownership, onAdd, onEdit, onRefund, onToast }: {
  gameId: string;
  ownership: GameOwnershipDTO;
  onAdd: (parentId?: string) => void;
  onRefund: (addOn: GameAddOnDTO) => void;
  onEdit: (addOn: GameAddOnDTO) => void;
  onToast: (message: string) => void;
}) {
  const router = useRouter();
  const [removed, setRemoved] = useState<Array<{ id: string; name: string }>>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const live = ownership.addOns.filter((item) => !item.deletedAt && !removed.some((record) => record.id === item.id))
    .sort((a, b) => (b.purchaseDate ?? b.createdAt).localeCompare(a.purchaseDate ?? a.createdAt));
  const childMap = new Map<string, GameAddOnDTO[]>();
  const ids = new Set(live.map((item) => item.id));
  for (const row of live) if (row.parentAddOnId && ids.has(row.parentAddOnId)) childMap.set(row.parentAddOnId, [...(childMap.get(row.parentAddOnId) ?? []), row]);
  const visible = live.filter((row) => !row.parentAddOnId || !ids.has(row.parentAddOnId)).flatMap((row) => [row, ...(childMap.get(row.id) ?? [])]);
  const cost = ownershipCost(ownership);
  const refunded = ownership.addOns.filter((row) => !row.deletedAt && row.includeInCost).reduce((sum, row) => sum + addOnRefundedAmount(row), 0);

  async function mutate(addOn: { id: string; name: string }, restore = false) {
    if (pending) return;
    setPending(addOn.id);
    setError("");
    try {
      const res = await fetch(`/api/games/${gameId}/ownerships/${ownership.id}/addons/${addOn.id}`, {
        method: restore ? "POST" : "DELETE",
        ...(restore ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) } : {})
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? (restore ? "恢复失败，请重试。" : "移除失败，请重试。"));
        return;
      }
      setRemoved((items) => restore ? items.filter((item) => item.id !== addOn.id) : [...items, { id: addOn.id, name: addOn.name }]);
      if (restore) onToast("追加内容已恢复，成本已重新计算");
      router.refresh();
    } catch { setError("网络异常，操作未完成，请重试。"); }
    finally { setPending(null); }
  }

  return <div className="game-addon-group">
    <dl className="game-addon-cost-summary" aria-label="版本投入明细">
      <div><dt>本体投入</dt><dd>{ownership.paidAmountCny == null ? "未记录" : currency(ownership.paidAmountCny)}</dd></div>
      <div><dt>追加投入</dt><dd>{currency(cost.addOnInvested)}</dd></div>
      <div><dt>累计投入</dt><dd>{currency(cost.invested)}</dd></div>
    </dl>
    {refunded > 0 && <div className="game-addon-net-summary"><span>追加退款 {currency(refunded)}</span><strong>真实成本 {currency(cost.realCost)}</strong></div>}
    <div className="game-addon-group-head"><h3>追加内容与消费 <span>{visible.length} 项</span></h3><button className="btn small secondary" type="button" disabled={Boolean(pending)} onClick={() => onAdd()}><Icon name="add-line" size="tag" />记录内容</button></div>
    {visible.length === 0 ? <p className="game-addon-group-empty">记录 DLC、季票、升级包或内购，也可以补充版本附送的内容。</p> : <div className="game-addon-group-list">
      {visible.map((addOn) => {
        const access = addOnAccess(addOn, ownership.addOns);
        const parent = ownership.addOns.find((item) => item.id === addOn.parentAddOnId);
        const refundAmount = addOnRefundedAmount(addOn);
        const noCharge = isNoChargeAddOn(addOn.acquisitionType);
        const origin = addOn.acquisitionType ? gameAddOnAcquisitionLabel[addOn.acquisitionType] : null;
        return <div className={`game-addon-row${parent ? " is-pass-content" : ""}`} id={`game-addon-${addOn.id}`} key={addOn.id}>
          <div className="game-addon-row-main">
            <strong>{addOn.name}</strong>
            {parent && <a className="game-addon-parent-link" href={`#game-addon-${parent.id}`}>季票：{parent.name}</a>}
            <div className="game-addon-row-meta">
              {addOn.type && <span>{gameAddOnTypeLabel[addOn.type] ?? addOn.type}</span>}
              {!noCharge && <span>{origin ?? "来源未注明"}</span>}
              {access.state !== "unknown" && <span className={`pill game-addon-access ${access.state}`}>{access.label}</span>}
              {access.expiry && <span>{access.state === "ended" ? "原到期日" : "权益至"} {dateText(access.expiry)}</span>}
              {addOn.purchaseDate && <span>{dateText(addOn.purchaseDate)}</span>}
              {!noCharge && !addOn.includeInCost && <span className="pill gray">未计入成本</span>}
            </div>
            {addOn.description && <p className="game-addon-row-description">{addOn.description}</p>}
          </div>
          <div className="game-addon-row-side">
            <span className={`game-addon-row-amount${noCharge ? " is-included" : ""}`}>{noCharge ? origin : currency(addOn.paidAmountCny)}</span>
            {refundAmount > 0 && <span className="game-addon-refunded">已退款 {currency(refundAmount)}</span>}
            <div className="game-addon-row-actions">
              {addOn.type === "SeasonPass" && addOn.acquisitionType !== "PASS_INCLUDED" && <button className="record-icon-btn" type="button" disabled={Boolean(pending)} title="添加季票包含的内容" aria-label={`添加季票内容：${addOn.name}`} onClick={() => onAdd(addOn.id)}><Icon name="add-line" size="tag" /></button>}
              {!noCharge && addOn.paidAmountCny > 0 && <button className="record-icon-btn" type="button" disabled={Boolean(pending)} title="退款记录" aria-label={`退款记录：${addOn.name}`} onClick={() => onRefund(addOn)}><Icon name="refund-2-line" size="tag" /></button>}
              <button className="record-icon-btn" type="button" disabled={Boolean(pending)} onClick={() => onEdit(addOn)} aria-label={`编辑追加内容：${addOn.name}`}><Icon name="edit-line" size="tag" /></button>
              <button className="record-icon-btn" type="button" disabled={Boolean(pending)} onClick={() => mutate(addOn)} aria-label={`移除追加内容：${addOn.name}`}><Icon name="delete-bin-line" size="tag" /></button>
            </div>
          </div>
        </div>;
      })}
    </div>}
    {removed.map((item) => <div className="game-addon-undo" key={item.id} role="status"><span>已移除「{item.name}」</span><button className="btn small secondary" type="button" disabled={Boolean(pending)} onClick={() => mutate(item, true)} aria-label={`撤销移除：${item.name}`}>{pending === item.id ? "恢复中…" : "撤销"}</button></div>)}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
