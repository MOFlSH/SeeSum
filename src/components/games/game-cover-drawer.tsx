"use client";

import { useEffect, useRef, useState } from "react";
import { ViewportPortal } from "@/components/viewport-portal";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import { gameSourceLabel } from "@/lib/game-source";
import type { GameDTO } from "@/lib/games/types";

type CoverCandidate = {
  url: string;
  kind: "cover" | "backdrop" | "screenshot";
  source: string;
  externalId: string;
  title: string;
};

type PendingCover =
  | { type: "file"; file: File; preview: string }
  | { type: "remote"; url: string; preview: string };

const KIND_LABEL: Record<CoverCandidate["kind"], string> = {
  cover: "封面",
  backdrop: "横图",
  screenshot: "截图"
};

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function GameCoverDrawer({
  game,
  onClose,
  onSaved
}: {
  game: GameDTO;
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const [pending, setPending] = useState<PendingCover | null>(null);
  const [candidates, setCandidates] = useState<CoverCandidate[]>([]);
  const [scraping, setScraping] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadedOnce, setLoadedOnce] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (pending?.type === "file") URL.revokeObjectURL(pending.preview);
    };
  }, [pending]);

  function closeDrawer() {
    if (!saving) onClose();
  }

  const dialogRef = useDialogFocus<HTMLElement>({ onClose: closeDrawer });

  function chooseFile() {
    setError("");
    fileInputRef.current?.click();
  }

  function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("请选择图片文件（PNG、JPEG、WebP、AVIF 等）。");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("图片不能超过 10 MiB。");
      return;
    }
    setError("");
    setPending({ type: "file", file, preview: URL.createObjectURL(file) });
  }

  async function loadCandidates() {
    setScraping(true);
    setError("");
    try {
      const response = await fetch(`/api/games/${game.id}/cover/candidates`);
      const body = await response.json().catch(() => null) as { candidates?: unknown; error?: unknown } | null;
      if (!response.ok) {
        throw new Error(typeof body?.error === "string" ? body.error : "获取刮削图片失败，请稍后重试。");
      }
      const rows = Array.isArray(body?.candidates) ? body.candidates : [];
      setCandidates(rows.filter(isCoverCandidate));
      setLoadedOnce(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "获取刮削图片失败，请稍后重试。");
    } finally {
      setScraping(false);
    }
  }

  async function saveCover() {
    if (!pending) return;
    setSaving(true);
    setError("");
    try {
      let response: Response;
      if (pending.type === "file") {
        const data = new FormData();
        data.append("file", pending.file);
        response = await fetch(`/api/games/${game.id}/cover`, { method: "POST", body: data });
      } else {
        response = await fetch(`/api/games/${game.id}/cover`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: pending.url })
        });
      }
      const body = await response.json().catch(() => null) as { error?: unknown } | null;
      if (!response.ok) {
        throw new Error(typeof body?.error === "string" ? body.error : "封面保存失败，请稍后重试。");
      }
      onSaved?.("封面已更新");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "封面保存失败，请稍后重试。");
    } finally {
      setSaving(false);
    }
  }

  const currentCover = proxiedCoverUrl(game.coverImage);
  const preview = pending?.preview ?? currentCover;
  const selectedRemoteUrl = pending?.type === "remote" ? pending.url : null;

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside
        ref={dialogRef}
        className="record-drawer-panel game-record-drawer-panel game-cover-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`管理「${game.title}」封面`}
      >
        <header className="record-drawer-head">
          <div>
            <h2>管理封面</h2>
            <p>「{game.title}」的卡片与详情页使用同一张封面图。</p>
          </div>
          <button className="record-icon-btn" type="button" aria-label="关闭" disabled={saving} onClick={closeDrawer}>
            <Icon name="close" size="card" />
          </button>
        </header>

        <div className="asset-drawer-form game-cover-drawer-body">
          <div className="game-cover-drawer-preview">
            <div className={`game-cover-drawer-frame${pending ? " is-pending" : ""}`}>
              {preview ? (
                <img src={preview} alt={`${game.title} 封面预览`} />
              ) : (
                <div className="game-cover-drawer-placeholder">
                  <Icon name="gamepad" size={36} />
                  <span>暂无封面</span>
                </div>
              )}
            </div>
            <div className="game-cover-drawer-copy">
              <strong>{pending ? "待保存的封面预览" : "当前封面"}</strong>
              <p>
                {pending
                  ? pending.type === "file"
                    ? "本地图片，保存后会写入游戏档案。"
                    : "来自刮削候选，保存后下载到本地并写入游戏档案。"
                  : game.coverImage
                    ? "可以上传本地图片替换，或从刮削结果中选择更合适的图片。"
                    : "还没有封面，可以自主上传，或先获取刮削图片再选择。"}
              </p>
              <div className="button-row">
                <button className="btn secondary" type="button" disabled={saving} onClick={chooseFile}>
                  <Icon name="image-add-line" size="tag" />
                  {game.coverImage ? "修改已有图片" : "上传封面图片"}
                </button>
                <button className="btn secondary" type="button" disabled={scraping || saving} onClick={loadCandidates}>
                  <Icon name="download-cloud-line" size="tag" />
                  {scraping ? "获取中…" : "获取刮削图片"}
                </button>
              </div>
              <input
                ref={fileInputRef}
                className="visually-hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/heif"
                onChange={onFileChange}
              />
            </div>
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <section className="game-cover-candidates" aria-label="刮削图片">
            <div className="game-cover-candidates-head">
              <div>
                <h3>刮削图片</h3>
                <p>{candidates.length > 0 ? "选择一张作为封面，保存后写入档案。" : "从已关联数据源和搜索匹配结果中收集可用图片。"}</p>
              </div>
              {candidates.length > 0 && (
                <button className="btn small secondary" type="button" disabled={scraping || saving} onClick={loadCandidates}>
                  {scraping ? "获取中…" : "重新获取"}
                </button>
              )}
            </div>

            {scraping && candidates.length === 0 && <p className="muted">正在获取刮削图片…</p>}
            {!scraping && loadedOnce && candidates.length === 0 && (
              <p className="game-cover-candidates-empty">没有找到可用的刮削图片，可以继续自主上传封面。</p>
            )}
            {candidates.length > 0 && (
              <div className="game-cover-candidates-grid">
                {candidates.map((candidate) => {
                  const selected = selectedRemoteUrl === candidate.url;
                  const isCurrent = !pending && (candidate.url === game.coverImage || candidate.url === game.externalCoverUrl);
                  return (
                    <button
                      key={candidate.url}
                      className={`game-cover-candidate${selected || isCurrent ? " is-selected" : ""}`}
                      type="button"
                      aria-pressed={selected || isCurrent}
                      title={candidate.title}
                      disabled={saving}
                      onClick={() => {
                        setError("");
                        setPending({ type: "remote", url: candidate.url, preview: proxiedCoverUrl(candidate.url) ?? candidate.url });
                      }}
                    >
                      <img src={proxiedCoverUrl(candidate.url) ?? candidate.url} alt="" loading="lazy" />
                      <span>{isCurrent ? "当前封面 · " : ""}{gameSourceLabel(candidate.source)} · {KIND_LABEL[candidate.kind] ?? "图片"}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <footer className="record-drawer-footer">
          <button
            className="btn secondary"
            type="button"
            disabled={saving}
            onClick={() => {
              if (pending) setPending(null);
              else onClose();
            }}
          >
            {pending ? "取消选择" : "关闭"}
          </button>
          <button className="btn primary" type="button" disabled={!pending || saving} onClick={saveCover}>
            {saving ? "保存中…" : "保存为封面"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}

function isCoverCandidate(value: unknown): value is CoverCandidate {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.url === "string"
    && (row.kind === "cover" || row.kind === "backdrop" || row.kind === "screenshot")
    && typeof row.source === "string"
    && typeof row.externalId === "string"
    && typeof row.title === "string";
}