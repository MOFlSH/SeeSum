"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ViewportPortal } from "@/components/viewport-portal";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { GameAddOnParentField, GameAddOnAccessFields } from "@/components/games/game-add-on-entitlement-fields";
import { GamePlatformBadge } from "@/components/games/game-platform-badge";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { gameAddOnTypeLabel, gameMediaFormatV2Label, gameOwnershipStatusLabel } from "@/lib/format";
import { platformDisplayLabel } from "@/lib/games/platforms";
import { GAME_ADD_ON_ACQUISITION_TYPES, gameAddOnAcquisitionLabel, isNoChargeAddOn } from "@/lib/games/add-on-options";
import type { GameAddOnDTO, GameDTO } from "@/lib/games/types";

const TYPE_OPTIONS = ["DLC", "SeasonPass", "Expansion", "Upgrade", "InGamePurchase", "PhysicalBonus", "Other"]
  .map((value) => ({ value, label: gameAddOnTypeLabel[value] ?? value }));

export function GameAddOnDrawer({ game, ownershipId, addOn, initialParentId = "", onClose, onToast }: {
  game: GameDTO;
  ownershipId: string;
  addOn?: GameAddOnDTO | null;
  initialParentId?: string;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const router = useRouter();
  const isEdit = Boolean(addOn);
  const [targetOwnershipId, setTargetOwnershipId] = useState(ownershipId);
  const selectedOwnership = game.ownerships.find((item) => item.id === targetOwnershipId);
  const [purchaseDate, setPurchaseDate] = useState(addOn ? isoDate(addOn.purchaseDate) : todayDate());
  const [type, setType] = useState(addOn?.type ?? "DLC");
  const [acquisitionType, setAcquisitionType] = useState<string>(addOn ? addOn.acquisitionType ?? "" : initialParentId ? "PASS_INCLUDED" : "PURCHASED");
  const [parentId, setParentId] = useState(addOn?.parentAddOnId ?? initialParentId);
  const [accessMode, setAccessMode] = useState(addOn ? addOn.accessStatus === "ENDED" ? "ENDED" : addOn.accessExpiresAt ? "EXPIRES" : addOn.accessStatus === "AVAILABLE" ? "AVAILABLE" : "UNSPECIFIED" : "AVAILABLE");
  const [expiresAt, setExpiresAt] = useState(isoDate(addOn?.accessExpiresAt));
  const passCandidates = (selectedOwnership?.addOns ?? []).filter((item) => !item.deletedAt && item.id !== addOn?.id && item.type === "SeasonPass" && item.acquisitionType !== "PASS_INCLUDED");
  const legacyUnlinked = Boolean(addOn?.acquisitionType === "PASS_INCLUDED" && !addOn.parentAddOnId && targetOwnershipId === ownershipId);
  const childrenCount = game.ownerships.flatMap((item) => item.addOns).filter((item) => !item.deletedAt && item.parentAddOnId === addOn?.id).length;
  const [paidAmount, setPaidAmount] = useState(addOn ? String(addOn.paidAmountCny) : "");
  const [includeInCost, setIncludeInCost] = useState(addOn?.includeInCost ?? true);
  const [moreOpen, setMoreOpen] = useState(Boolean(addOn && (addOn.originalAmount != null || addOn.purchaseChannel || addOn.orderNumber || addOn.description)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const noCharge = isNoChargeAddOn(acquisitionType);
  const title = isEdit ? "编辑追加内容" : "记录追加内容";
  const acquisitionOptions: Array<{ value: string; label: string }> = GAME_ADD_ON_ACQUISITION_TYPES.map((value) => ({ value, label: gameAddOnAcquisitionLabel[value] }));
  if (isEdit && !addOn?.acquisitionType) acquisitionOptions.unshift({ value: "", label: "未注明（历史记录）" });

  function closeDrawer() { if (!saving) onClose(); }
  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const nextErrors: Record<string, string> = {};
    if (!text("name")) nextErrors.name = "请填写内容名称。";
    if (!selectedOwnership) nextErrors.targetOwnershipId = "请选择归属版本。";
    if (acquisitionType === "PASS_INCLUDED" && !parentId && !legacyUnlinked) nextErrors.parentAddOnId = "请选择所属季票。";
    if (accessMode === "EXPIRES" && !expiresAt) nextErrors.accessExpiresAt = "请选择权益到期日。";
    const amountText = paidAmount.trim();
    const amount = noCharge ? 0 : amountText ? Number(amountText) : null;
    if (amount == null) nextErrors.paidAmountCny = "请填写实际支付金额；没有付款时请选择对应的获得方式。";
    else if (!Number.isFinite(amount) || amount < 0) nextErrors.paidAmountCny = "实际支付金额必须是大于等于 0 的数字。";
    const originalAmount = text("originalAmount") ? Number(text("originalAmount")) : null;
    const originalCurrency = text("originalCurrency").toUpperCase() || null;
    if (originalAmount != null && (!Number.isFinite(originalAmount) || originalAmount < 0)) nextErrors.originalAmount = "原币金额必须是大于等于 0 的数字。";
    if ((originalAmount == null) !== (originalCurrency == null) || (originalCurrency != null && originalCurrency.length !== 3)) nextErrors.originalAmount = "原币金额与三位币种代码需同时填写。";
    setErrors(nextErrors);
    if (nextErrors.originalAmount) setMoreOpen(true);
    if (Object.keys(nextErrors).length) return;
    const payload = {
      name: text("name"), type: type || null, acquisitionType: acquisitionType || null,
      parentAddOnId: acquisitionType === "PASS_INCLUDED" ? parentId || null : null,
      accessStatus: accessMode === "UNSPECIFIED" ? null : accessMode === "ENDED" ? "ENDED" : "AVAILABLE",
      accessExpiresAt: accessMode === "EXPIRES" || accessMode === "ENDED" ? expiresAt || null : null,
      originalAmount, originalCurrency, paidAmountCny: amount, purchaseDate: purchaseDate || null,
      purchaseChannel: text("purchaseChannel") || null, orderNumber: text("orderNumber") || null,
      includeInCost: noCharge ? false : includeInCost, description: text("description") || null,
      ...(isEdit ? { targetOwnershipId } : {})
    };
    const base = `/api/games/${game.id}/ownerships/${isEdit ? ownershipId : targetOwnershipId}/addons`;
    setSaving(true);
    try {
      const res = await fetch(isEdit ? `${base}/${addOn?.id}` : base, {
        method: isEdit ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const fields = Object.fromEntries(Object.entries(body?.fieldErrors ?? {}).map(([key, values]) => [key, Array.isArray(values) ? values.join("；") : String(values)]));
        setErrors({ ...fields, submit: body?.error ?? "保存失败，请稍后再试。" });
        if (fields.originalAmount || fields.originalCurrency) setMoreOpen(true);
        return;
      }
      onToast(isEdit ? "追加内容已更新" : "追加内容已记录");
      onClose();
      router.refresh();
    } catch {
      setErrors({ submit: "网络异常，未能保存，请重试。" });
    } finally { setSaving(false); }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside ref={dialogRef} className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div><h2>{title}</h2><p>{game.title}</p></div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}><Icon name="close" size="card" /></button>
        </header>
        <form className="asset-drawer-form" id="game-addon-form" onSubmit={submit}>
          <div className="form-section">
            <h3 className="section-title">归属版本</h3>
            {game.ownerships.length > 1 && <CustomSelect name="targetOwnershipId" ariaLabel="归属版本" value={targetOwnershipId} onChange={(value) => { setTargetOwnershipId(value); setParentId(""); }} options={game.ownerships.map((item, index) => ({ value: item.id, label: `版本 ${index + 1} · ${platformDisplayLabel(item.platform)} · ${item.editionName || gameMediaFormatV2Label[item.mediaFormat]}${item.region ? ` · ${item.region}` : ""}${item.ownershipStatus !== "ACTIVE" ? ` · ${gameOwnershipStatusLabel[item.ownershipStatus]}` : ""}` }))} />}
            {selectedOwnership && <div className="game-addon-ownership-context"><GamePlatformBadge platform={selectedOwnership.platform} /><span>{selectedOwnership.editionName || gameMediaFormatV2Label[selectedOwnership.mediaFormat]}{selectedOwnership.region ? ` · ${selectedOwnership.region}` : ""}</span></div>}
            {errors.targetOwnershipId && <p className="field-error" role="alert">{errors.targetOwnershipId}</p>}
          </div>
          <div className="form-section">
            <h3 className="section-title">内容信息</h3>
            <label className="field"><span>名称 *</span><input className="input" name="name" defaultValue={addOn?.name ?? ""} maxLength={200} placeholder="例如：扩展包 / 季票 / 升级包" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "game-addon-name-error" : undefined} />{errors.name && <em id="game-addon-name-error" className="field-error">{errors.name}</em>}</label>
            <div className="form-grid two">
              <div className="field"><span>内容类型</span><CustomSelect name="type" ariaLabel="内容类型" value={type} onChange={setType} options={[{ value: "", label: "未分类" }, ...TYPE_OPTIONS]} /></div>
              <div className="field"><span>获得方式</span><CustomSelect name="acquisitionType" ariaLabel="获得方式" value={acquisitionType} onChange={setAcquisitionType} options={acquisitionOptions} /></div>
            </div>
            <GameAddOnParentField acquisitionType={acquisitionType} parentId={parentId} onParentChange={setParentId} candidates={passCandidates} siblings={selectedOwnership?.addOns ?? []} legacyUnlinked={legacyUnlinked} error={errors.parentAddOnId} />
          </div>
          <div className="form-section">
            <h3 className="section-title">金额与日期</h3>
            {noCharge ? <p className="game-addon-source-note" role="status"><Icon name="information-line" size="card" /><span>{gameAddOnAcquisitionLabel[acquisitionType as keyof typeof gameAddOnAcquisitionLabel]}，单独付款为 ¥0，不重复计入成本。</span></p> : <label className="field"><span>人民币实际支付金额 *</span><input className="input" name="paidAmountCny" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} inputMode="decimal" placeholder="填写实际支付金额" aria-required="true" aria-invalid={Boolean(errors.paidAmountCny)} aria-describedby={errors.paidAmountCny ? "game-addon-paid-error" : undefined} />{errors.paidAmountCny && <em id="game-addon-paid-error" className="field-error">{errors.paidAmountCny}</em>}</label>}
            <div className="field"><span>获得日期</span><DatePicker name="purchaseDate" ariaLabel="获得日期" value={purchaseDate} onChange={setPurchaseDate} /></div>
            {!noCharge && <label className="check-field game-addon-cost-check"><input type="checkbox" checked={includeInCost} onChange={(event) => setIncludeInCost(event.target.checked)} /><span>计入该版本投入</span></label>}
          </div>
          <GameAddOnAccessFields inheritsPass={acquisitionType === "PASS_INCLUDED" && Boolean(parentId)} accessMode={accessMode} onAccessModeChange={setAccessMode} expiresAt={expiresAt} onExpiresChange={setExpiresAt} error={errors.accessExpiresAt} />
          {childrenCount > 0 && <p className="game-addon-field-hint">该季票关联 {childrenCount} 项内容。调整归属版本时，关联内容会一起移动。</p>}
          <details className="game-addon-more" open={moreOpen} onToggle={(event) => setMoreOpen(event.currentTarget.open)}>
            <summary><span>更多信息</span><span className="game-addon-more-hint">原币、渠道、订单与备注</span><Icon name="arrow-down-s" size="card" /></summary>
            <div className="game-addon-more-body">
              <div className="form-grid two">
                <label className="field"><span>原币金额</span><input className="input" name="originalAmount" defaultValue={addOn?.originalAmount != null ? String(addOn.originalAmount) : ""} inputMode="decimal" aria-invalid={Boolean(errors.originalAmount)} aria-describedby={errors.originalAmount || errors.originalCurrency ? "game-addon-original-error" : undefined} /></label>
                <label className="field"><span>原币币种</span><input className="input" name="originalCurrency" defaultValue={addOn?.originalCurrency ?? ""} placeholder="CNY / USD / JPY" maxLength={3} /></label>
              </div>
              {(errors.originalAmount || errors.originalCurrency) && <p id="game-addon-original-error" className="field-error">{errors.originalAmount || errors.originalCurrency}</p>}
              <div className="form-grid two">
                <label className="field"><span>购买渠道</span><input className="input" name="purchaseChannel" defaultValue={addOn?.purchaseChannel ?? ""} maxLength={100} placeholder="eShop / Steam / 淘宝…" /></label>
                <label className="field"><span>订单号</span><input className="input" name="orderNumber" defaultValue={addOn?.orderNumber ?? ""} maxLength={100} /></label>
              </div>
              <label className="field"><span>备注</span><textarea className="textarea" name="description" defaultValue={addOn?.description ?? ""} rows={3} maxLength={5000} placeholder="包含内容、兑换说明等" /></label>
            </div>
          </details>
          {errors.submit && <p className="form-error" role="alert">{errors.submit}</p>}
        </form>
        <footer className="record-drawer-footer"><button className="btn secondary" type="button" disabled={saving} onClick={closeDrawer}>取消</button><button className="btn primary" type="submit" form="game-addon-form" disabled={saving}>{saving ? "保存中…" : isEdit ? "保存修改" : "记录内容"}</button></footer>
      </aside>
    </div>
  </ViewportPortal>;
}
