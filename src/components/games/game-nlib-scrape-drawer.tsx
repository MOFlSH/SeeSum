"use client";

import { useState } from "react";
import { ViewportPortal } from "@/components/viewport-portal";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { SwitchTitleSearch } from "@/components/games/switch-title-search";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { GameDTO } from "@/lib/games/types";
import type { NormalizedGameCandidate } from "@/lib/game-metadata/types";

const DESCRIPTION_PREVIEW_LENGTH = 160;

/**
 * 已有档案的 Switch 刮削入口。
 * 只补简介/开发商/发行商/发售日/类型与外部链接，不覆盖标题、评分、游玩状态、备注。
 */
export function GameNlibScrapeDrawer({
  game,
  onClose,
  onSaved
}: {
  game: GameDTO;
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const existingLink = game.externalLinks.find(
    (link) => link.source.toLowerCase() === "nlib" && link.externalId
  );
  const [tid, setTid] = useState(existingLink?.externalId ?? "");
  const [candidate, setCandidate] = useState<NormalizedGameCandidate | null>(null);
  const [looking, setLooking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [applyCover, setApplyCover] = useState(!game.coverImage);

  function closeDrawer() {
    if (!saving) onClose();
  }

  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  async function lookupTitleId(rawTid: string = tid) {
    const normalized = rawTid.trim().replace(/[\s-]/g, "").toUpperCase();
    if (!/^[0-9A-F]{16}$/.test(normalized)) {
      setError("请输入 16 位十六进制 Title ID，例如 0100F2C0115B6000。");
      return;
    }
    setLooking(true);
    setError("");
    setCandidate(null);
    try {
      const res = await fetch(`/api/games/lookup?source=nlib&externalId=${encodeURIComponent(normalized)}`);
      const body = (await res.json().catch(() => null)) as
        | { candidate?: NormalizedGameCandidate; error?: unknown }
        | null;
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "查询失败，请稍后再试。");
        return;
      }
      if (!body?.candidate) {
        setError("未找到该 Title ID 对应的游戏。");
        return;
      }
      setCandidate(body.candidate);
      setApplyCover(!game.coverImage);
    } catch {
      setError("查询请求失败，请稍后再试。");
    } finally {
      setLooking(false);
    }
  }

  async function save() {
    if (!candidate) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/games/${game.id}/scrape-nlib`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tid: candidate.externalId, applyCover })
      });
      const body = (await res.json().catch(() => null)) as
        | { coverApplied?: boolean; error?: unknown }
        | null;
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "写入档案失败，请稍后再试。");
        return;
      }
      onSaved?.(body?.coverApplied ? "已补全 Switch 资料并更新封面" : "已补全 Switch 资料");
      onClose();
    } catch {
      setError("写入档案失败，请稍后再试。");
    } finally {
      setSaving(false);
    }
  }

  const description = candidate?.description?.trim();
  const previewDescription = description && description.length > DESCRIPTION_PREVIEW_LENGTH
    ? `${description.slice(0, DESCRIPTION_PREVIEW_LENGTH)}…`
    : description;

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside
        ref={dialogRef}
        className="record-drawer-panel game-record-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`按 Title ID 补全「${game.title}」资料`}
      >
        <header className="record-drawer-head">
          <div>
            <h2>Switch 刮削</h2>
            <p>按 Nintendo Switch Title ID 补全「{game.title}」的资料。</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>

        <div className="asset-drawer-form">
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="gamepad" size="card" />
              Title ID 识别
            </h3>
            <SwitchTitleSearch
              initialQueries={[game.title, game.originalTitle ?? ""]}
              selectedTid={candidate?.externalId ?? existingLink?.externalId ?? null}
              disabled={looking || saving}
              autoFocus
              onPick={(pickedTid) => {
                setTid(pickedTid);
                void lookupTitleId(pickedTid);
              }}
            />
            <p className="muted game-import-status">或直接输入 16 位基础游戏 Title ID：</p>
            <div className="form-grid two">
              <label className="field">
                <span>Title ID</span>
                <input
                  className="input"
                  value={tid}
                  onChange={(e) => setTid(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void lookupTitleId();
                    }
                  }}
                  placeholder="0100F2C0115B6000"
                  aria-label="Switch Title ID"
                  spellCheck={false}
                />
              </label>
              <div className="field game-import-submit-field">
                <button className="btn" type="button" disabled={looking || saving} onClick={() => void lookupTitleId()}>
                  {looking ? "查询中…" : "查询"}
                </button>
              </div>
            </div>
            <p className="muted game-import-status">
              16 位十六进制基础游戏 ID；update / DLC 版本请填写其基础游戏 ID。
            </p>
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          {candidate && (
            <>
              <div className="form-section">
                <h3 className="section-title">
                  <Icon name="file-info-line" size="card" />
                  刮削结果
                </h3>
                <div className="game-import-candidates">
                  <div className="game-import-candidate active">
                    <div className="game-import-candidate-cover">
                      {candidate.coverUrl ? (
                        <img src={proxiedCoverUrl(candidate.coverUrl) ?? undefined} alt="" />
                      ) : (
                        <Icon name="gamepad" size={20} />
                      )}
                    </div>
                    <div className="game-import-candidate-copy">
                      <strong>{candidate.title}</strong>
                      <span>
                        {candidate.releaseDate?.slice(0, 4) ?? ""}
                        {candidate.publishers.length > 0 ? ` · ${candidate.publishers[0]}` : ""}
                        {candidate.genres.length > 0 ? ` · ${candidate.genres.slice(0, 3).join(" / ")}` : ""}
                      </span>
                      {previewDescription && <span>{previewDescription}</span>}
                    </div>
                  </div>
                </div>
                {candidate.coverUrl && (
                  <label className="check-field">
                    <input type="checkbox" checked={applyCover} onChange={(e) => setApplyCover(e.target.checked)} />
                    <span>将 Switch 图标设为封面{game.coverImage ? "（会替换当前封面）" : ""}</span>
                  </label>
                )}
                <p className="muted game-import-status">
                  只更新简介、开发商、发行商、发售日期、类型与外部链接，不会覆盖标题、评分、游玩状态、备注与持有消费。
                </p>
              </div>
            </>
          )}
        </div>

        <footer className="record-drawer-footer">
          <button className="btn secondary" type="button" disabled={saving} onClick={closeDrawer}>取消</button>
          <button className="btn primary" type="button" disabled={saving || !candidate} onClick={() => void save()}>
            {saving ? "写入中…" : "写入档案"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}