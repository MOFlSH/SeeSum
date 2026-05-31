"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";

export function AssetDetailActions({ assetId, uploadOnly = false }: { assetId: string; uploadOnly?: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    const data = new FormData();
    data.append("assetId", assetId);
    data.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: data });
    const attachment = await res.json();
    if (file.type.startsWith("image/")) {
      await fetch(`/api/assets/${assetId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "cover", coverImage: attachment.thumbnailPath ?? attachment.filePath }) });
    }
    setBusy(false);
    router.refresh();
  }

  async function uploadFromUrl() {
    const url = prompt("输入图片 URL");
    if (!url) return;
    setBusy(true);
    const data = new FormData();
    data.append("assetId", assetId);
    data.append("url", url);
    const res = await fetch("/api/upload", { method: "POST", body: data });
    const attachment = await res.json();
    if (res.ok && attachment.thumbnailPath) {
      await fetch(`/api/assets/${assetId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "cover", coverImage: attachment.thumbnailPath }) });
    } else if (!res.ok) {
      alert(attachment.error ?? "无法从 URL 上传封面");
    }
    setBusy(false);
    router.refresh();
  }

  async function quick(action: "maintenance" | "addon") {
    const name = prompt(action === "maintenance" ? "维护说明" : "附加项名称");
    if (!name) return;
    const cost = Number(prompt("费用金额", "0") ?? 0);
    await fetch(`/api/assets/${assetId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(action === "maintenance" ? { action, type: "其它", cost, description: name, date: new Date().toISOString() } : { action, name, amount: cost, purchaseDate: new Date().toISOString(), included: true })
    });
    router.refresh();
  }

  return (
    <div
      className="button-row"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file) upload(file);
      }}
    >
      <input ref={inputRef} hidden type="file" onChange={(event) => event.target.files?.[0] && upload(event.target.files[0])} />
      <button className="btn secondary" disabled={busy} onClick={() => inputRef.current?.click()} type="button"><Icon name="upload-cloud-2" size="card" />{busy ? "上传中" : "上传附件"}</button>
      <button className="btn secondary" disabled={busy} onClick={uploadFromUrl} type="button"><Icon name="link" size="card" />URL 封面</button>
      {!uploadOnly && (
        <>
          <button className="btn secondary" onClick={() => quick("maintenance")} type="button"><Icon name="add" size="card" />维护记录</button>
          <button className="btn secondary" onClick={() => quick("addon")} type="button"><Icon name="image" size="card" />附加项</button>
        </>
      )}
    </div>
  );
}
