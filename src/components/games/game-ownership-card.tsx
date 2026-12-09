"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import {
  gameAcquisitionTypeLabel,
  gameMediaFormatV2Label,
  gameOwnershipStatusLabel,
  currency
} from "@/lib/format";
import type { GameDTO, GameOwnershipDTO } from "@/lib/games/types";
import { platformDisplayLabel } from "@/lib/games/platforms";
import { GamePlatformBadge } from "@/components/games/game-platform-badge";
import { GameOwnershipActions, type OwnershipActionMode } from "@/components/games/game-ownership-actions";
import { GameOwnershipDrawer } from "@/components/games/game-ownership-drawer";

function canSell(ownership: GameOwnershipDTO) {
  return (
    ownership.ownershipStatus === "ACTIVE" &&
    ownership.acquisitionType === "PURCHASED" &&
    (ownership.mediaFormat === "CARTRIDGE" || ownership.mediaFormat === "DISC")
  );
}

function canReturn(ownership: GameOwnershipDTO) {
  return ownership.ownershipStatus === "ACTIVE" && ownership.acquisitionType === "BORROWED";
}

function canEndAccess(ownership: GameOwnershipDTO) {
  return ownership.ownershipStatus === "ACTIVE" && ownership.acquisitionType === "SUBSCRIPTION";
}

export function GameOwnershipCard({
  game,
  ownership,
  onToast
}: {
  game: GameDTO;
  ownership: GameOwnershipDTO;
  onToast: (message: string) => void;
}) {
  const router = useRouter();
  const [action, setAction] = useState<OwnershipActionMode | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function softDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/games/${game.id}/ownerships/${ownership.id}`, { method: "DELETE" });
      if (!res.ok) {
        onToast("删除失败，请稍后再试。");
        setDeleting(false);
        return;
      }
      onToast("持有版本已移除");
      router.refresh();
    } catch {
      setDeleting(false);
      onToast("删除失败，请稍后再试。");
    }
  }

  const actionMode = canSell(ownership) ? "sell" : canReturn(ownership) ? "return" : canEndAccess(ownership) ? "end_access" : null;

  return (
    <div className={`game-ownership-card card ${ownership.ownershipStatus === "ACTIVE" ? "" : "muted"}`}>
      <div className="game-ownership-card-head">
        <div className="game-ownership-card-title">
          <strong><GamePlatformBadge platform={ownership.platform} fullName variant="text" /></strong>
          {ownership.editionName && <span className="pill">{ownership.editionName}</span>}
          <span className={`pill ${ownership.ownershipStatus === "ACTIVE" ? "green" : "gray"}`}>
            {gameOwnershipStatusLabel[ownership.ownershipStatus] ?? ownership.ownershipStatus}
          </span>
        </div>
        <div className="game-ownership-card-head-actions">
          <button className="btn small" type="button" onClick={() => setEditOpen(true)} aria-label={`编辑持有版本：${platformDisplayLabel(ownership.platform)}`}>
            <Icon name="edit-line" size="tag" />编辑
          </button>
          {actionMode && (
            <button className="btn small" type="button" onClick={() => setAction(actionMode)}>
              <Icon name="exchange-line" size="tag" />
              {actionMode === "sell" ? "卖出" : actionMode === "return" ? "归还" : "结束访问权"}
            </button>
          )}
          {confirmDelete ? (
            <span className="game-detail-confirm">
              <button className="btn small danger" type="button" disabled={deleting} onClick={softDelete}>
                {deleting ? "处理中…" : "确认移除"}
              </button>
              <button className="btn small" type="button" onClick={() => setConfirmDelete(false)}>取消</button>
            </span>
          ) : (
            <button className="btn small" type="button" onClick={() => setConfirmDelete(true)} aria-label="移除持有版本">
              <Icon name="delete-bin-line" size="tag" />
            </button>
          )}
        </div>
      </div>

      <div className="game-ownership-card-meta">
        <span className="pill">{gameMediaFormatV2Label[ownership.mediaFormat] ?? ownership.mediaFormat}</span>
        <span className="pill">{gameAcquisitionTypeLabel[ownership.acquisitionType] ?? ownership.acquisitionType}</span>
        {ownership.region && <span className="pill">{ownership.region}</span>}
        {ownership.store && <span className="pill">{ownership.store}</span>}
        {ownership.purchaseChannel && <span className="pill">{ownership.purchaseChannel}</span>}
        {ownership.orderNumber && <span className="pill">{ownership.orderNumber}</span>}
      </div>

      <div className="game-ownership-card-fields">
        <div className="game-ownership-card-field">
          <span>购入 / 获得日期</span>
          <strong>{ownership.purchaseDate?.slice(0, 10) ?? "-"}</strong>
        </div>
        <div className="game-ownership-card-field">
          <span>人民币支付</span>
          <strong>{ownership.paidAmountCny != null ? currency(ownership.paidAmountCny) : "-"}</strong>
        </div>
        {ownership.originalPrice != null && (
          <div className="game-ownership-card-field">
            <span>原币金额</span>
            <strong>{ownership.originalPrice} {ownership.originalCurrency ?? ""}</strong>
          </div>
        )}
        {ownership.ownershipStatus === "SOLD" && (
          <>
            <div className="game-ownership-card-field">
              <span>卖出回收</span>
              <strong>{ownership.soldAmountCny != null ? currency(ownership.soldAmountCny) : "-"}</strong>
            </div>
            <div className="game-ownership-card-field">
              <span>卖出日期 / 渠道</span>
              <strong>{ownership.soldDate?.slice(0, 10) ?? "-"}{ownership.soldChannel ? ` · ${ownership.soldChannel}` : ""}</strong>
            </div>
          </>
        )}
        {ownership.wishTargetPriceSnapshot != null && (
          <div className="game-ownership-card-field">
            <span>愿望目标价快照</span>
            <strong>{ownership.wishTargetPriceSnapshot} {ownership.wishTargetCurrencySnapshot ?? ""}</strong>
          </div>
        )}
      </div>

      {action && (
        <GameOwnershipActions
          gameId={game.id}
          ownership={ownership}
          mode={action}
          onClose={() => setAction(null)}
          onToast={onToast}
        />
      )}
      {editOpen && (
        <GameOwnershipDrawer
          game={game}
          ownership={ownership}
          onClose={() => setEditOpen(false)}
          onSaved={(message) => { onToast(message); router.refresh(); }}
        />
      )}
    </div>
  );
}
