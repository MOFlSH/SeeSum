"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { gamePlayStatusLabel } from "@/lib/format";
import type { GameDTO } from "@/lib/games/types";

type MergeableField = "title" | "coverImage" | "description" | "rating" | "playStatus" | "notes";

const FIELD_LABELS: Record<MergeableField, string> = {
  title: "标题",
  coverImage: "封面",
  description: "简介",
  rating: "评分",
  playStatus: "游玩状态",
  notes: "备注"
};

export function GameMergeDrawer({
  source,
  target,
  onClose,
  onSaved
}: {
  source: GameDTO;
  target: GameDTO;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const [pick, setPick] = useState<Record<MergeableField, "source" | "target">>({
    title: "source",
    coverImage: "source",
    description: "source",
    rating: "source",
    playStatus: "source",
    notes: "source"
  });
  const bothHaveWish = Boolean(source.wish && target.wish);
  const [wishResolution, setWishResolution] = useState<"keep_target" | "keep_source">("keep_target");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function fieldValue(game: GameDTO, field: MergeableField): string {
    switch (field) {
      case "title": return game.title;
      case "coverImage": return game.coverImage ? "有封面" : "无封面";
      case "description": return game.description ?? "—";
      case "rating": return game.rating != null ? game.rating.toFixed(1) : "未评分";
      case "playStatus": return gamePlayStatusLabel[game.playStatus] ?? game.playStatus;
      case "notes": return game.notes ?? "—";
    }
  }

  async function submit() {
    setSaving(true);
    try {
      const selectedFields: Record<string, unknown> = {};
      for (const field of Object.keys(pick) as MergeableField[]) {
        const chosen = pick[field] === "source" ? source : target;
        switch (field) {
          case "title": selectedFields.title = chosen.title; break;
          case "coverImage": selectedFields.coverImage = chosen.coverImage; break;
          case "description": selectedFields.description = chosen.description; break;
          case "rating": selectedFields.rating = chosen.rating; break;
          case "playStatus": selectedFields.playStatus = chosen.playStatus; break;
          case "notes": selectedFields.notes = chosen.notes; break;
        }
      }
      const res = await fetch("/api/games/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: source.id,
          targetId: target.id,
          selectedFields,
          wishResolution
        })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setErrors({ submit: body?.error ?? "合并失败，请稍后再试。" });
        return;
      }
      onSaved("游戏档案已合并");
      onClose();
      router.push(`/games/${target.id}`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel" role="dialog" aria-modal="true" aria-label="合并游戏档案">
        <header className="record-drawer-head">
          <div>
            <h2>合并游戏档案</h2>
            <p>「{source.title}」将合并到「{target.title}」；持有版本、愿望与外部链接会迁移到保留档案。</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size="card" />
          </button>
        </header>
        <div className="asset-drawer-form" style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          <div className="form-section">
            <h3 className="section-title">逐字段选择保留内容</h3>
            <div className="game-merge-fields">
              {(Object.keys(FIELD_LABELS) as MergeableField[]).map((field) => (
                <div className="game-merge-field" key={field}>
                  <span className="game-merge-field-label">{FIELD_LABELS[field]}</span>
                  <div className="game-merge-options" role="radiogroup" aria-label={FIELD_LABELS[field]}>
                    <button
                      type="button"
                      className={`pill ${pick[field] === "source" ? "green" : ""}`}
                      aria-pressed={pick[field] === "source"}
                      onClick={() => setPick((current) => ({ ...current, [field]: "source" }))}
                    >
                      源：{fieldValue(source, field)}
                    </button>
                    <button
                      type="button"
                      className={`pill ${pick[field] === "target" ? "green" : ""}`}
                      aria-pressed={pick[field] === "target"}
                      onClick={() => setPick((current) => ({ ...current, [field]: "target" }))}
                    >
                      目标：{fieldValue(target, field)}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {bothHaveWish && (
            <div className="form-section">
              <h3 className="section-title">愿望信息冲突</h3>
              <p className="game-merge-wish-note">两个档案都有愿望信息，请选择保留哪一个：</p>
              <div className="game-merge-options" role="radiogroup" aria-label="愿望信息">
                <button type="button" className={`pill ${wishResolution === "keep_target" ? "green" : ""}`} aria-pressed={wishResolution === "keep_target"} onClick={() => setWishResolution("keep_target")}>
                  保留目标（{target.wish?.priority ?? ""}）
                </button>
                <button type="button" className={`pill ${wishResolution === "keep_source" ? "green" : ""}`} aria-pressed={wishResolution === "keep_source"} onClick={() => setWishResolution("keep_source")}>
                  保留源（{source.wish?.priority ?? ""}）
                </button>
              </div>
            </div>
          )}
          {errors.submit && <p className="form-error">{errors.submit}</p>}
        </div>
        <footer className="record-drawer-footer">
          <button className="btn" type="button" onClick={onClose}>取消</button>
          <button className="btn primary" type="button" disabled={saving} onClick={submit}>
            {saving ? "合并中…" : "确认合并"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
