"use client";

import { useCallback, useRef, useState } from "react";
import type { RefObject } from "react";
import { ViewportPortal } from "@/components/viewport-portal";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { useFormDirty } from "@/components/use-form-dirty";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { AssetForm } from "./asset-form";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
  focusTargetGoal?: boolean;
  initialCategoryId?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export function AssetDrawer({ asset, meta, onClose, onSaved, focusTargetGoal = false, initialCategoryId, returnFocusRef }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const isDirty = useFormDirty(formRef);
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const requestClose = useCallback(() => {
    // 保存进行中不允许关闭，避免请求成功但面板状态被拆掉。
    if (busy) return;
    if (confirmClose) {
      setConfirmClose(false);
      return;
    }
    if (isDirty()) {
      setConfirmClose(true);
      return;
    }
    onClose();
  }, [busy, confirmClose, isDirty, onClose]);

  const dialogRef = useDialogFocus<HTMLDivElement>({ onClose: requestClose, returnFocus: returnFocusRef });

  return <ViewportPortal>
    <div
      ref={dialogRef}
      className="drawer"
      role="dialog"
      aria-modal="true"
      aria-label={asset ? "修改资产" : "录入资产"}
      onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}
    >
      <div className="drawer-panel">
        <AssetForm
          asset={asset}
          meta={meta}
          onClose={requestClose}
          onSaved={onSaved}
          focusTargetGoal={focusTargetGoal}
          initialCategoryId={initialCategoryId}
          formRef={formRef}
          onBusyChange={setBusy}
        />
      </div>
      {confirmClose && (
        <UnsavedChangesDialog onKeepEditing={() => setConfirmClose(false)} onDiscard={onClose} />
      )}
    </div>
  </ViewportPortal>;
}
