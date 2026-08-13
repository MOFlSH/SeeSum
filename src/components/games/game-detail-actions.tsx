"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import type { GameDTO } from "@/lib/games/types";

const GameCatalogDrawer = dynamic(() => import("@/components/games/game-catalog-drawer").then((m) => m.GameCatalogDrawer), { loading: () => null });
const GameOwnershipDrawer = dynamic(() => import("@/components/games/game-ownership-drawer").then((m) => m.GameOwnershipDrawer), { loading: () => null });
const GameWishDrawer = dynamic(() => import("@/components/games/game-wish-drawer").then((m) => m.GameWishDrawer), { loading: () => null });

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
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [trashing, setTrashing] = useState(false);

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
    <div className="game-detail-actions">
      <button className="btn small" type="button" onClick={() => setWishOpen(true)}>
        <Icon name="star-line" size="tag" />{game.wish ? "编辑愿望" : "加入愿望单"}
      </button>
      <button className="btn small" type="button" onClick={() => setOwnershipOpen(true)}>
        <Icon name="add-line" size="tag" />新增持有版本
      </button>
      <button className="btn small" type="button" onClick={() => setCatalogOpen(true)}>
        <Icon name="edit-line" size="tag" />编辑档案
      </button>
      {confirmTrash ? (
        <span className="game-detail-confirm">
          <span className="pill gray">确认移入回收站？</span>
          <button className="btn small danger" type="button" disabled={trashing} onClick={trashGame}>
            {trashing ? "处理中…" : "确认"}
          </button>
          <button className="btn small" type="button" onClick={() => setConfirmTrash(false)}>取消</button>
        </span>
      ) : (
        <button className="btn small" type="button" onClick={() => setConfirmTrash(true)} aria-label="移入回收站">
          <Icon name="delete-bin-line" size="tag" />
        </button>
      )}

      {catalogOpen && (
        <GameCatalogDrawer game={game} onClose={() => setCatalogOpen(false)} onSaved={(message) => { onToast(message); router.refresh(); }} />
      )}
      {ownershipOpen && (
        <GameOwnershipDrawer game={game} onClose={() => setOwnershipOpen(false)} onSaved={(message) => { onToast(message); router.refresh(); }} />
      )}
      {wishOpen && (
        <GameWishDrawer game={game} onClose={() => setWishOpen(false)} onSaved={(message) => { onToast(message); router.refresh(); }} />
      )}
    </div>
  );
}
