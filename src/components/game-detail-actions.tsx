"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { isPhysicalMedia } from "@/lib/game-cost";
import type { Game, GameStatus } from "@/lib/types";

const GameDrawer = dynamic(() => import("@/components/game-drawer").then((mod) => mod.GameDrawer), { loading: () => null });

type Props = {
  game: Game;
};

export function GameDetailActions({ game }: Props) {
  const router = useRouter();
  const actionsRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingSell, setConfirmingSell] = useState(false);
  const [sellDate, setSellDate] = useState("");
  const [sellPrice, setSellPrice] = useState<number>(0);
  const [sellChannel, setSellChannel] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [retryingCover, setRetryingCover] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const canSell = isPhysicalMedia(game.mediaFormat) && game.status !== "SOLD";
  const hasExternalLinks = (game.externalLinks?.length ?? 0) > 0;
  const canRetryCover = !!game.externalCoverUrl;

  useEffect(() => {
    function closeOnOutside(event: MouseEvent) {
      if (!actionsRef.current?.contains(event.target as Node)) setMoreMenuOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, []);

  async function patchStatus(status: GameStatus) {
    setMoreMenuOpen(false);
    await fetch(`/api/games/${game.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "status", status })
    });
    router.refresh();
  }

  async function handleSyncMetadata() {
    setMoreMenuOpen(false);
    setSyncing(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/games/${game.id}/sync-metadata`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "同步失败");
      }
      router.refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "同步失败");
    } finally {
      setSyncing(false);
    }
  }

  async function handleRetryCover() {
    setMoreMenuOpen(false);
    setRetryingCover(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/games/${game.id}/cover/retry`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.ok === false) {
        throw new Error(data?.error ?? "封面下载失败");
      }
      router.refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "封面下载失败");
    } finally {
      setRetryingCover(false);
    }
  }

  async function handleSell() {
    await fetch(`/api/games/${game.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "sell",
        soldDate: sellDate || new Date().toISOString(),
        soldPrice: sellPrice,
        soldChannel: sellChannel || null
      })
    });
    setConfirmingSell(false);
    router.refresh();
  }

  async function handleTrash() {
    await fetch(`/api/games/${game.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "trash" })
    });
    router.push("/games");
    router.refresh();
  }

  return (
    <>
      <div className="asset-detail-actions game-detail-actions" ref={actionsRef}>
        <button className="btn game-detail-action-primary" onClick={() => setEditing(true)}>
          <Icon name="pencil" size="card" />
          编辑
        </button>

        <div className="asset-action-menu game-detail-more-menu">
          <button
            aria-expanded={moreMenuOpen}
            aria-haspopup="menu"
            className="btn secondary"
            onClick={() => setMoreMenuOpen((open) => !open)}
            type="button"
          >
            <Icon name="more" size="card" />
            更多
          </button>
          {moreMenuOpen && (
            <div className="asset-action-menu-panel right" role="menu">
              {game.status !== "PLAYING" && (
                <button className="asset-action-menu-item" onClick={() => patchStatus("PLAYING")} role="menuitem" type="button">
                  <Icon name="play" size="card" />
                  标记为在玩
                </button>
              )}
              {game.status !== "FINISHED" && (
                <button className="asset-action-menu-item" onClick={() => patchStatus("FINISHED")} role="menuitem" type="button">
                  <Icon name="check" size="card" />
                  标记为已通关
                </button>
              )}
              {canSell && (
                <button className="asset-action-menu-item" onClick={() => { setMoreMenuOpen(false); setConfirmingSell(true); }} role="menuitem" type="button">
                  <Icon name="money-cny-circle" size="card" />
                  卖出回血
                </button>
              )}
              {hasExternalLinks && (
                <button className="asset-action-menu-item" onClick={handleSyncMetadata} disabled={syncing} role="menuitem" type="button">
                  <Icon name={syncing ? "loader-4" : "refresh"} size="card" className={syncing ? "seesum-spinner" : undefined} />
                  {syncing ? "同步中" : "同步元数据"}
                </button>
              )}
              {canRetryCover && (
                <button className="asset-action-menu-item" onClick={handleRetryCover} disabled={retryingCover} role="menuitem" type="button">
                  <Icon name={retryingCover ? "loader-4" : "image"} size="card" className={retryingCover ? "seesum-spinner" : undefined} />
                  {retryingCover ? "下载中" : "重试封面"}
                </button>
              )}
            </div>
          )}
        </div>

        <button className="btn secondary danger-ghost game-detail-action-danger" onClick={() => setConfirmingDelete(true)}>
          <Icon name="delete-bin-6" size="card" />
          删除
        </button>
      </div>

      {actionError && (
        <div className="form-error-banner" style={{ marginTop: 12 }}>
          <Icon name="error-warning" />
          <span>{actionError}</span>
        </div>
      )}

      {editing && (
        <GameDrawer
          game={game}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); router.refresh(); }}
        />
      )}

      {confirmingSell && (
        <div className="drawer" role="dialog" aria-modal="true">
          <div className="drawer-panel" style={{ maxWidth: 480 }}>
            <div className="drawer-header-sticky">
              <div>
                <div className="eyebrow">卖出回血</div>
                <h1>{game.title}</h1>
              </div>
              <button className="btn secondary" onClick={() => setConfirmingSell(false)} type="button">取消</button>
            </div>
            <div className="form-section">
              <div className="form-grid">
                <div className="field">
                  <label>卖出日期</label>
                  <input
                    className="input"
                    type="date"
                    value={sellDate}
                    onChange={(e) => setSellDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>卖出价格 (CNY)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(Number(e.target.value))}
                  />
                </div>
                <div className="field full">
                  <label>卖出渠道</label>
                  <input
                    className="input"
                    value={sellChannel}
                    onChange={(e) => setSellChannel(e.target.value)}
                    placeholder="例如 闲鱼、二手店"
                  />
                </div>
              </div>
            </div>
            <div style={{ padding: "0 24px 24px", display: "flex", gap: 12, justifyContent: "flex-end" }}>
              <button className="btn secondary" onClick={() => setConfirmingSell(false)} type="button">取消</button>
              <button className="btn" onClick={handleSell} type="button">确认卖出</button>
            </div>
          </div>
        </div>
      )}

      {confirmingDelete && (
        <div className="drawer" role="dialog" aria-modal="true">
          <div className="drawer-panel" style={{ maxWidth: 420 }}>
            <div className="drawer-header-sticky">
              <div>
                <div className="eyebrow">确认移至回收站</div>
                <h1>{game.title}</h1>
              </div>
            </div>
            <div style={{ padding: "16px 24px" }}>
              <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
                移至回收站后，该游戏将不再出现在游戏库中，但可在回收站恢复。相关 DLC 和追加内容将一并保留。
              </p>
            </div>
            <div style={{ padding: "0 24px 24px", display: "flex", gap: 12, justifyContent: "flex-end" }}>
              <button className="btn secondary" onClick={() => setConfirmingDelete(false)} type="button">取消</button>
              <button className="btn danger" onClick={handleTrash} type="button">移至回收站</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
