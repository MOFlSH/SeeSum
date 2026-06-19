"use client";

import { GameForm } from "./game-form";
import type { Game } from "@/lib/types";

type Props = {
  game?: Game | null;
  onClose: () => void;
  onSaved: () => void;
};

export function GameDrawer({ game, onClose, onSaved }: Props) {
  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label={game ? "修改游戏" : "新增游戏"}>
      <div className="drawer-panel">
        <GameForm game={game} onClose={onClose} onSaved={onSaved} />
      </div>
    </div>
  );
}
