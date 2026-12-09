"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { FormEvent, useState } from "react";
import { DatePicker, isoDate } from "@/components/date-picker";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { gamePlayStatusLabel } from "@/lib/format";
import type { GameDTO } from "@/lib/games/types";

const PLAY_STATUS_OPTIONS = ["BACKLOG", "PLAYING", "FINISHED", "COMPLETED", "PAUSED", "DROPPED", "ARCHIVED"].map(
  (value) => ({ value, label: gamePlayStatusLabel[value] ?? value })
);

export function GameCatalogDrawer({
  game,
  onClose,
  onSaved
}: {
  game?: GameDTO | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const isEdit = Boolean(game);
  const [playStatus, setPlayStatus] = useState(game?.playStatus ?? "BACKLOG");
  const [releaseDate, setReleaseDate] = useState(game?.releaseDate ? isoDate(game.releaseDate) : "");
  const [rating, setRating] = useState(game?.rating != null ? String(game.rating) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function closeDrawer() {
    if (!saving) onClose();
  }

  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  const title = isEdit ? "编辑游戏档案" : "新增游戏";
  const endpoint = isEdit ? `/api/games/${game?.id}` : "/api/games";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextErrors: Record<string, string> = {};
    const titleValue = String(data.get("title") ?? "").trim();
    if (!titleValue) nextErrors.title = "请填写游戏名称。";
    const ratingValue = rating ? Number(rating) : null;
    if (ratingValue != null && (ratingValue < 1 || ratingValue > 10 || !Number.isInteger(ratingValue * 2))) {
      nextErrors.rating = "评分需在 1.0–10.0 之间，步进 0.5。";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      title: titleValue,
      originalTitle: String(data.get("originalTitle") ?? "") || null,
      sortTitle: String(data.get("sortTitle") ?? "") || null,
      description: String(data.get("description") ?? "") || null,
      developer: String(data.get("developer") ?? "") || null,
      publisher: String(data.get("publisher") ?? "") || null,
      releaseDate: releaseDate || null,
      genres: String(data.get("genres") ?? "") || null,
      playStatus,
      rating: ratingValue,
      notes: String(data.get("notes") ?? "") || null
    };

    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setErrors({ submit: body?.error ?? "保存失败，请稍后再试。" });
        return;
      }
      onSaved?.(isEdit ? "游戏档案已更新" : "游戏已创建");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside ref={dialogRef} className="record-drawer-panel game-record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>游戏档案只保存作品元数据；持有版本在单独的抽屉中记录。</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <form className="asset-drawer-form" id="game-catalog-form" onSubmit={submit}>
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="file-list-3" size="card" />
              基本信息
            </h3>
            <label className="field">
              <span>游戏名称 *</span>
              <input className="input" name="title" defaultValue={game?.title ?? ""} placeholder="例如：塞尔达传说 王国之泪" />
              {errors.title && <em className="field-error">{errors.title}</em>}
            </label>
            <label className="field">
              <span>原始名称 / 外文名</span>
              <input className="input" name="originalTitle" defaultValue={game?.originalTitle ?? ""} />
            </label>
            <label className="field">
              <span>排序名称</span>
              <input className="input" name="sortTitle" defaultValue={game?.sortTitle ?? ""} />
            </label>
            <label className="field">
              <span>游戏简介</span>
              <textarea className="textarea" name="description" defaultValue={game?.description ?? ""} rows={3} />
            </label>
            <div className="form-grid two">
              <label className="field">
                <span>开发商</span>
                <input className="input" name="developer" defaultValue={game?.developer ?? ""} />
              </label>
              <label className="field">
                <span>发行商</span>
                <input className="input" name="publisher" defaultValue={game?.publisher ?? ""} />
              </label>
            </div>
            <div className="form-grid two">
              <div className="field">
                <span>发售日期</span>
                <DatePicker name="releaseDate" value={releaseDate} onChange={setReleaseDate} />
              </div>
              <label className="field">
                <span>类型（逗号分隔）</span>
                <input className="input" name="genres" defaultValue={game?.genres ?? ""} placeholder="动作, 冒险" />
              </label>
            </div>
          </div>

          <div className="form-section">
            <h3 className="section-title">
              <Icon name="star-line" size="card" />
              状态与评分
            </h3>
            <div className="form-grid two">
              <div className="field">
                <span>游玩状态</span>
                <CustomSelect name="playStatus" value={playStatus} onChange={(v) => setPlayStatus(v as typeof playStatus)} options={PLAY_STATUS_OPTIONS} />
              </div>
              <label className="field">
                <span>评分（1.0–10.0，0.5 步进）</span>
                <input className="input" value={rating} onChange={(e) => setRating(e.target.value)} placeholder="留空表示未评分" inputMode="decimal" />
                {errors.rating && <em className="field-error">{errors.rating}</em>}
              </label>
            </div>
            <label className="field">
              <span>备注</span>
              <textarea className="textarea" name="notes" defaultValue={game?.notes ?? ""} rows={3} />
            </label>
          </div>
          {errors.submit && <p className="form-error">{errors.submit}</p>}
        </form>
        <footer className="record-drawer-footer">
          <button className="btn secondary" type="button" disabled={saving} onClick={closeDrawer}>取消</button>
          <button className="btn primary" type="submit" form="game-catalog-form" disabled={saving}>
            {saving ? "保存中…" : isEdit ? "保存修改" : "创建游戏"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
