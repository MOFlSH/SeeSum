"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import type { Asset, Category, Location, Tag } from "@/lib/types";
import { detailEditorOpenEvent } from "@/lib/detail-interactions";

const AssetDrawer = dynamic(() => import("@/components/asset-drawer").then((mod) => mod.AssetDrawer), { loading: () => null });
const AssetRecordDrawer = dynamic(() => import("@/components/asset-record-drawer").then((mod) => mod.AssetRecordDrawer), { loading: () => null });
const SubscriptionDrawer = dynamic(() => import("@/components/subscription-drawer").then((mod) => mod.SubscriptionDrawer), { loading: () => null });

type Props = {
  assetId: string;
  asset?: Asset | null;
  meta?: { categories: Category[]; tags: Tag[]; locations: Location[] };
  uploadOnly?: boolean;
};

export function AssetDetailActions({ assetId, asset, meta, uploadOnly = false }: Props) {
  const router = useRouter();
  const coverInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const recordTriggerRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [recordDrawer, setRecordDrawer] = useState<"maintenance" | "addon" | null>(null);
  const [openMenu, setOpenMenu] = useState<"add" | "more" | null>(null);
  const [urlDrawerOpen, setUrlDrawerOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [coverUrl, setCoverUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    function closeOnOutside(event: MouseEvent) {
      if (!actionsRef.current?.contains(event.target as Node)) setOpenMenu(null);
    }
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, []);

  useEffect(() => {
    if (uploadOnly || !asset) return;
    const openEditor = (event: Event) => {
      const entityId = (event as CustomEvent<{ entityId?: string }>).detail?.entityId;
      if (entityId !== assetId) return;
      setOpenMenu(null);
      setEditing(true);
    };
    window.addEventListener(detailEditorOpenEvent, openEditor);
    return () => window.removeEventListener(detailEditorOpenEvent, openEditor);
  }, [asset, assetId, uploadOnly]);

  async function upload(file: File, purpose: "cover" | "attachment") {
    if (busy) return;
    if (purpose === "cover" && !file.type.startsWith("image/")) {
      showToast("资产图标需要上传图片");
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.append("assetId", assetId);
      data.append("purpose", purpose);
      data.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: data });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(result?.error ?? "上传失败");
        return;
      }

      if (purpose === "cover") {
        const coverImage = result?.thumbnailPath ?? result?.originalPath;
        if (!coverImage) {
          showToast("上传成功但未返回图标路径，请刷新后重试");
          return;
        }
        const coverResponse = await fetch(`/api/assets/${assetId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "cover", coverImage })
        });
        const coverResult = await coverResponse.json().catch(() => null);
        if (!coverResponse.ok) {
          throw new Error(coverResult?.error ?? "图标关联失败，请重试");
        }
        showToast("资产图标已更新");
      } else {
        showToast("附件已上传");
      }
      router.refresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "上传失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function uploadFromUrl(url: string) {
    if (busy) return;
    const nextUrl = url.trim();
    if (!nextUrl) {
      setUrlError("请输入图片 URL。");
      return;
    }
    if (!/^https?:\/\//i.test(nextUrl)) {
      setUrlError("URL 需要以 http:// 或 https:// 开头。");
      return;
    }
    setBusy(true);
    setUrlError("");
    try {
      const data = new FormData();
      data.append("assetId", assetId);
      data.append("purpose", "cover");
      data.append("url", nextUrl);
      const res = await fetch("/api/upload", { method: "POST", body: data });
      const cover = await res.json().catch(() => null);
      if (!res.ok) {
        setUrlError(cover?.error ?? "无法从 URL 上传图标。");
        return;
      }

      const coverImage = cover?.thumbnailPath ?? cover?.originalPath;
      if (!coverImage) {
        setUrlError("上传成功但未返回图标路径，请刷新后重试。");
        return;
      }
      const coverResponse = await fetch(`/api/assets/${assetId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cover", coverImage })
      });
      const coverResult = await coverResponse.json().catch(() => null);
      if (!coverResponse.ok) {
        throw new Error(coverResult?.error ?? "图标关联失败，请重试");
      }
      setUrlDrawerOpen(false);
      setCoverUrl("");
      showToast("URL 图标已更新");
      router.refresh();
    } catch (error) {
      setUrlError(error instanceof Error ? error.message : "无法从 URL 上传图标，请重试。");
    } finally {
      setBusy(false);
    }
  }

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 1800);
  }

  async function trashAsset() {
    if (!asset || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/assets/${assetId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "trash" })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error ?? "移入回收站失败，请重试");
      }
      setDeleteOpen(false);
      setOpenMenu(null);
      router.push("/assets");
      router.refresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "移入回收站失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  const coverUploadButton = (
    <button className="asset-action-menu-item" disabled={busy} onClick={() => { setOpenMenu(null); coverInputRef.current?.click(); }} role="menuitem" type="button">
      <Icon name="image-add" size="card" />{busy ? "上传中" : "上传资产图标"}
    </button>
  );

  const attachmentUploadButton = (
    <button className="asset-action-menu-item" disabled={busy} onClick={() => { setOpenMenu(null); attachmentInputRef.current?.click(); }} role="menuitem" type="button">
      <Icon name="upload-cloud-2" size="card" />{busy ? "上传中" : "上传附件"}
    </button>
  );

  return (
    <>
      <div
        className="asset-detail-actions"
        ref={actionsRef}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file) upload(file, uploadOnly ? "attachment" : "cover");
        }}
      >
        <input ref={coverInputRef} hidden type="file" accept="image/*" onChange={(event) => event.target.files?.[0] && upload(event.target.files[0], "cover")} />
        <input ref={attachmentInputRef} hidden type="file" onChange={(event) => event.target.files?.[0] && upload(event.target.files[0], "attachment")} />
        {uploadOnly ? (
          <button className="btn secondary" disabled={busy} onClick={() => attachmentInputRef.current?.click()} type="button"><Icon name="upload-cloud-2" size="card" />{busy ? "上传中" : "上传附件"}</button>
        ) : (
          <>
            <button className="btn" disabled={!asset || !meta} onClick={() => setEditing(true)} type="button">
              <Icon name="pencil" size="card" />编辑资产
            </button>
            <div className="asset-action-menu">
              <button ref={recordTriggerRef} className="btn secondary" aria-expanded={openMenu === "add"} aria-haspopup="menu" onClick={() => setOpenMenu(openMenu === "add" ? null : "add")} type="button"><Icon name="add" size="card" />添加记录</button>
              {openMenu === "add" && <div className="asset-action-menu-panel" role="menu">
                <button className="asset-action-menu-item" onClick={() => { setOpenMenu(null); setRecordDrawer("maintenance"); }} role="menuitem" type="button"><Icon name="tools" size="card" />添加维护记录</button>
                <button className="asset-action-menu-item" onClick={() => { setOpenMenu(null); setRecordDrawer("addon"); }} role="menuitem" type="button"><Icon name="price-tag-3" size="card" />添加附加项</button>
              </div>}
            </div>
            <div className="asset-action-menu">
              <button className="btn secondary" aria-expanded={openMenu === "more"} aria-haspopup="menu" onClick={() => setOpenMenu(openMenu === "more" ? null : "more")} type="button"><Icon name="more" size="card" />更多</button>
              {openMenu === "more" && <div className="asset-action-menu-panel right" role="menu">
                {coverUploadButton}
                {attachmentUploadButton}
                <button className="asset-action-menu-item" disabled={busy} onClick={() => { setOpenMenu(null); setUrlDrawerOpen(true); }} role="menuitem" type="button"><Icon name="links" size="card" />设置 URL 图标</button>
                <button className="asset-action-menu-item danger" disabled={busy} onClick={() => { setOpenMenu(null); setDeleteOpen(true); }} role="menuitem" type="button"><Icon name="delete-bin-6" size="card" />移至回收站</button>
              </div>}
            </div>
          </>
        )}
      </div>
      {editing && asset && meta && (
        asset.isSubscription ? (
          <SubscriptionDrawer asset={asset} meta={meta} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); router.refresh(); }} />
        ) : (
          <AssetDrawer asset={asset} meta={meta} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); router.refresh(); }} />
        )
      )}
      {recordDrawer && asset && (
        <AssetRecordDrawer assetId={assetId} assetName={asset.name} mode={recordDrawer} returnFocusRef={recordTriggerRef} onClose={() => setRecordDrawer(null)} onSaved={showToast} />
      )}
      {urlDrawerOpen && (
        <div className="record-drawer-backdrop">
          <aside className="record-drawer-panel url-cover-drawer" role="dialog" aria-modal="true" aria-label="设置 URL 图标">
            <header className="record-drawer-head">
              <div>
                <h2>设置 URL 图标</h2>
                <p>{asset ? `为 ${asset.name} 设置一张网络图片图标` : "设置一张网络图片图标"}</p>
              </div>
              <button className="record-icon-btn" disabled={busy} onClick={() => setUrlDrawerOpen(false)} type="button" aria-label="关闭">
                <Icon name="close" size="card" />
              </button>
            </header>
            <form
              className="url-cover-form"
              onSubmit={(event) => {
                event.preventDefault();
                uploadFromUrl(coverUrl);
              }}
            >
              <div className="url-cover-field">
                <label>图片 URL</label>
                <div className="url-cover-input">
                  <Icon name="links" size="card" />
                  <input
                    autoFocus
                    placeholder="https://example.com/cover.jpg"
                    value={coverUrl}
                    onChange={(event) => {
                      setCoverUrl(event.target.value);
                      if (urlError) setUrlError("");
                    }}
                  />
                </div>
                {urlError && <span className="record-error">{urlError}</span>}
              </div>
              <div className="url-cover-hint">
                <Icon name="image" size="card" />
                <div>
                  <strong>建议使用清晰的 JPG、PNG 或 WebP 图片</strong>
                  <span>保存后会下载图片并更新资产图标，不会写入附件列表。</span>
                </div>
              </div>
            </form>
            <footer className="record-drawer-footer">
              <button className="btn secondary" disabled={busy} onClick={() => setUrlDrawerOpen(false)} type="button">取消</button>
              <button className="btn" disabled={busy} onClick={() => uploadFromUrl(coverUrl)} type="button">{busy ? "保存中" : "保存图标"}</button>
            </footer>
          </aside>
        </div>
      )}
      {deleteOpen && asset && (
        <div className="confirm-dialog-backdrop" onMouseDown={() => !busy && setDeleteOpen(false)}>
          <section className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="确认删除">
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">Move to Trash</span>
              <h2>移至回收站？</h2>
              <p>「{asset.name}」会移至回收站，稍后仍可恢复。相关记录和附件不会立即永久删除。</p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" disabled={busy} onClick={() => setDeleteOpen(false)} type="button">取消</button>
              <button className="btn danger" disabled={busy} onClick={trashAsset} type="button">{busy ? "处理中" : "移至回收站"}</button>
            </div>
          </section>
        </div>
      )}
      {toast && <div className="asset-toast">{toast}</div>}
    </>
  );
}
