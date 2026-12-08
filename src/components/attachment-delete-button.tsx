"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icon";

type AttachmentDeleteButtonProps = {
  assetId: string;
  attachmentId: string;
  fileName: string;
};

export function AttachmentDeleteButton({ assetId, attachmentId, fileName }: AttachmentDeleteButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function removeAttachment() {
    setBusy(true);
    await fetch(`/api/assets/${assetId}/attachments/${attachmentId}`, { method: "DELETE" });
    setBusy(false);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button className="attachment-delete-btn" onClick={() => setOpen(true)} type="button" aria-label={`删除附件 ${fileName}`}>
        <Icon name="delete-bin-6" size="card" />
      </button>
      {open && (
        <div className="confirm-dialog-backdrop" onMouseDown={() => setOpen(false)}>
          <section className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="确认删除附件">
            <div className="confirm-dialog-icon"><Icon name="delete-bin-6" size={22} /></div>
            <div className="confirm-dialog-copy">
              <span className="eyebrow">Delete Attachment</span>
              <h2>删除附件？</h2>
              <p>「{fileName}」会从附件列表中移除，本地上传文件也会一并删除。</p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" onClick={() => setOpen(false)} type="button">取消</button>
              <button className="btn danger" disabled={busy} onClick={removeAttachment} type="button">{busy ? "删除中" : "删除附件"}</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
