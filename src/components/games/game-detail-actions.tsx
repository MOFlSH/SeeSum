"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { platformShortLabel } from "@/lib/games/platforms";
import type { GameDTO } from "@/lib/games/types";
import { abortRequest, isAbortError } from "@/lib/request-abort";

const GameCatalogDrawer = dynamic(() => import("@/components/games/game-catalog-drawer").then((m) => m.GameCatalogDrawer), { loading: () => null });
const GameOwnershipDrawer = dynamic(() => import("@/components/games/game-ownership-drawer").then((m) => m.GameOwnershipDrawer), { loading: () => null });
const GameWishDrawer = dynamic(() => import("@/components/games/game-wish-drawer").then((m) => m.GameWishDrawer), { loading: () => null });
const GameCoverDrawer = dynamic(() => import("@/components/games/game-cover-drawer").then((m) => m.GameCoverDrawer), { loading: () => null });
const GameMergeDrawer = dynamic(() => import("@/components/games/game-merge-drawer").then((m) => m.GameMergeDrawer), { loading: () => null });

export function GameDetailActions({
  game,
  onToast
}: {
  game: GameDTO;
  onToast: (message: string) => void;
}) {
  const router = useRouter();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [ownershipOpen, setOwnershipOpen] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTarget, setMergeTarget] = useState<GameDTO | null>(null);
  const [mergeSearch, setMergeSearch] = useState("");
  const [mergeCandidates, setMergeCandidates] = useState<GameDTO[]>([]);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [mergeError, setMergeError] = useState("");
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const desktopMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!mobileMenuRef.current?.contains(event.target as Node)) setMobileMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!desktopMoreOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!desktopMoreRef.current?.contains(event.target as Node)) setDesktopMoreOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDesktopMoreOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [desktopMoreOpen]);

  useEffect(() => {
    if (!mergeOpen || mergeTarget) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setMergeLoading(true);
      setMergeError("");
      try {
        const params = new URLSearchParams({ view: "library", excludeId: game.id });
        if (mergeSearch.trim()) params.set("search", mergeSearch.trim());
        const res = await fetch(`/api/games?${params.toString()}`, { signal: controller.signal });
        if (!res.ok) throw new Error("目标档案加载失败");
        const rows = await res.json();
        if (!controller.signal.aborted) setMergeCandidates(Array.isArray(rows) ? rows : []);
      } catch (error) {
        if (isAbortError(error, controller.signal)) return;
        setMergeError("目标档案加载失败，请稍后再试。");
      } finally {
        if (!controller.signal.aborted) setMergeLoading(false);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      abortRequest(controller);
    };
  }, [game.id, mergeOpen, mergeSearch, mergeTarget]);

  async function trashGame() {
    setTrashing(true);
    try {
      const res = await fetch(`/api/games/${game.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "trash" })
      });
      if (!res.ok) {
        onToast("移入回收站失败，请稍后再试。");
        setTrashing(false);
        return;
      }
      router.push("/games");
      router.refresh();
    } catch {
      setTrashing(false);
      onToast("移入回收站失败，请稍后再试。");
    }
  }

  return (
    <>
      <div className="game-detail-mobile-actions" ref={mobileMenuRef}>
        <button className="btn game-detail-mobile-primary" type="button" onClick={() => setCatalogOpen(true)}>
          <Icon name="edit-line" size="tag" />编辑档案
        </button>
        <div className="game-detail-mobile-menu">
          <button
            className="btn secondary game-detail-mobile-menu-trigger"
            type="button"
            aria-haspopup="menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="game-detail-mobile-menu"
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <Icon name="more-2" size="tag" />更多
          </button>
          {mobileMenuOpen && (
            <div className="game-detail-mobile-menu-panel" id="game-detail-mobile-menu" role="menu" aria-label="更多游戏操作">
              {confirmTrash ? (
                <div className="game-detail-mobile-confirm">
                  <span>确认移入回收站？</span>
                  <div>
                    <button className="btn small danger" type="button" disabled={trashing} onClick={trashGame}>
                      {trashing ? "处理中…" : "确认"}
                    </button>
                    <button className="btn small secondary" type="button" onClick={() => setConfirmTrash(false)}>取消</button>
                  </div>
                </div>
              ) : (
                <>
                  <button className="game-detail-mobile-menu-item" type="button" role="menuitem" onClick={() => { setMobileMenuOpen(false); setWishOpen(true); }}>
                    <Icon name="star-line" size="tag" />{game.wish ? "编辑愿望" : "加入愿望单"}
                  </button>
                  <button className="game-detail-mobile-menu-item" type="button" role="menuitem" onClick={() => { setMobileMenuOpen(false); setOwnershipOpen(true); }}>
                    <Icon name="add-line" size="tag" />新增持有版本
                  </button>
                  <button className="game-detail-mobile-menu-item" type="button" role="menuitem" onClick={() => { setMobileMenuOpen(false); setCoverOpen(true); }}>
                    <Icon name="image-line" size="tag" />{game.coverImage ? "更换封面" : "设置封面"}
                  </button>
                  <button className="game-detail-mobile-menu-item" type="button" role="menuitem" onClick={() => { setMobileMenuOpen(false); setMergeOpen(true); setMergeTarget(null); }}>
                    <Icon name="git-merge-line" size="tag" />合并档案
                  </button>
                  <button className="game-detail-mobile-menu-item danger" type="button" role="menuitem" onClick={() => setConfirmTrash(true)}>
                    <Icon name="delete-bin-line" size="tag" />移入回收站
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="game-detail-actions">
      <button className="btn small game-detail-action-primary" type="button" onClick={() => setCatalogOpen(true)}>
        <Icon name="edit-line" size="tag" />编辑档案
      </button>
      <button className="btn small secondary" type="button" onClick={() => setOwnershipOpen(true)}>
        <Icon name="add-line" size="tag" />新增持有版本
      </button>
      <div className="asset-action-menu game-detail-more-menu" ref={desktopMoreRef}>
        <button className="btn small secondary" type="button" aria-haspopup="menu" aria-expanded={desktopMoreOpen} onClick={() => setDesktopMoreOpen((open) => !open)}>
          <Icon name="more-2" size="tag" />更多
        </button>
        {desktopMoreOpen && (
          <div className="asset-action-menu-panel right" role="menu" aria-label="更多游戏操作">
            <button className="asset-action-menu-item" type="button" role="menuitem" onClick={() => { setDesktopMoreOpen(false); setCoverOpen(true); }}>
              <Icon name="image-line" size="card" />{game.coverImage ? "更换封面" : "设置封面"}
            </button>
            <button className="asset-action-menu-item" type="button" role="menuitem" onClick={() => { setDesktopMoreOpen(false); setWishOpen(true); }}>
              <Icon name="star-line" size="card" />{game.wish ? "编辑愿望" : "加入愿望单"}
            </button>
            <button className="asset-action-menu-item" type="button" role="menuitem" onClick={() => { setDesktopMoreOpen(false); setMergeOpen(true); setMergeTarget(null); }}>
              <Icon name="git-merge-line" size="card" />合并档案
            </button>
            {confirmTrash ? (
              <div className="game-detail-more-confirm">
                <span>确认移入回收站？</span>
                <div>
                  <button className="btn small danger" type="button" disabled={trashing} onClick={trashGame}>{trashing ? "处理中…" : "确认"}</button>
                  <button className="btn small secondary" type="button" onClick={() => setConfirmTrash(false)}>取消</button>
                </div>
              </div>
            ) : (
              <button className="asset-action-menu-item danger" type="button" role="menuitem" onClick={() => setConfirmTrash(true)}>
                <Icon name="delete-bin-line" size="card" />移入回收站
              </button>
            )}
          </div>
        )}
      </div>

      {catalogOpen && (
        <GameCatalogDrawer game={game} onClose={() => setCatalogOpen(false)} onSaved={(message) => { onToast(message); router.refresh(); }} />
      )}
      {ownershipOpen && (
        <GameOwnershipDrawer game={game} onClose={() => setOwnershipOpen(false)} onSaved={(message) => { onToast(message); router.refresh(); }} />
      )}
      {wishOpen && (
        <GameWishDrawer game={game} onClose={() => setWishOpen(false)} onSaved={(message) => { onToast(message); router.refresh(); }} />
      )}
      {coverOpen && (
        <GameCoverDrawer game={game} onClose={() => setCoverOpen(false)} onSaved={(message) => { onToast(message); router.refresh(); }} />
      )}
      {mergeOpen && !mergeTarget && (
        <div className="record-drawer-backdrop">
          <aside className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label="选择合并目标">
            <header className="record-drawer-head">
              <div><h2>选择合并目标</h2><p>「{game.title}」的持有版本、愿望和外部链接将迁移到目标档案。</p></div>
              <button className="record-icon-btn" type="button" aria-label="关闭" onClick={() => setMergeOpen(false)}><Icon name="close" size="card" /></button>
            </header>
            <div className="asset-drawer-form">
              <label className="field"><span>搜索目标档案</span><input className="input" value={mergeSearch} onChange={(event) => setMergeSearch(event.target.value)} placeholder="输入游戏名称…" /></label>
              {mergeLoading && <p className="muted">搜索中…</p>}
              {mergeError && <p className="form-error">{mergeError}</p>}
              <div className="game-import-candidates">
                {mergeCandidates.map((candidate) => (
                  <button className="game-import-candidate" type="button" key={candidate.id} onClick={() => setMergeTarget(candidate)}>
                    <div className="game-import-candidate-copy"><strong>{candidate.title}</strong><span>{candidate.summary.platforms.map(platformShortLabel).join(" / ") || "暂无持有平台"}</span></div>
                  </button>
                ))}
                {!mergeLoading && mergeCandidates.length === 0 && <p className="muted">没有可合并的目标档案。</p>}
              </div>
            </div>
            <footer className="record-drawer-footer"><button className="btn secondary" type="button" onClick={() => setMergeOpen(false)}>取消</button></footer>
          </aside>
        </div>
      )}
      {mergeOpen && mergeTarget && (
        <GameMergeDrawer
          source={game}
          target={mergeTarget}
          onClose={() => { setMergeTarget(null); setMergeOpen(false); }}
          onSaved={(message) => onToast(message)}
        />
      )}
      </div>
    </>
  );
}
