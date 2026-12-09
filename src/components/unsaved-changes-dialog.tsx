"use client";

import { useDialogFocus } from "@/components/use-dialog-focus";
import { Icon } from "@/components/icon";

type Props = {
  onKeepEditing: () => void;
  onDiscard: () => void;
};

/**
 * 弹层内的轻量未保存确认，不使用浏览器 confirm。
 * 自己管理焦点：Tab 不会穿透到底层抽屉，Esc 等同于“继续编辑”，
 * 关闭后把焦点还给打开确认前所在的控件。
 */
export function UnsavedChangesDialog({ onKeepEditing, onDiscard }: Props) {
  const dialogRef = useDialogFocus<HTMLDivElement>({ onClose: onKeepEditing });

  return (
    <div
      ref={dialogRef}
      className="confirm-dialog-backdrop unsaved-changes-backdrop"
      data-dialog-layer="confirm"
      onMouseDown={onKeepEditing}
    >
      <section
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label="放弃未保存的修改"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="confirm-dialog-icon"><Icon name="error-warning" size={22} /></div>
        <div className="confirm-dialog-copy">
          <span className="eyebrow">Unsaved Changes</span>
          <h2>放弃未保存的修改？</h2>
          <p>关闭后本次填写的内容不会保留，可以继续编辑后再保存。</p>
        </div>
        <div className="confirm-dialog-actions">
          <button className="btn secondary" onClick={onDiscard} type="button">放弃修改</button>
          <button className="btn" onClick={onKeepEditing} type="button">继续编辑</button>
        </div>
      </section>
    </div>
  );
}