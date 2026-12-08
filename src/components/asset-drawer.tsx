"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { AssetForm } from "./asset-form";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
  focusTargetGoal?: boolean;
  initialCategoryId?: string;
};

export function AssetDrawer({ asset, meta, onClose, onSaved, focusTargetGoal = false, initialCategoryId }: Props) {
  const dialogRef = useDialogFocus<HTMLDivElement>({ onClose });

  return <ViewportPortal>
    <div ref={dialogRef} className="drawer" role="dialog" aria-modal="true" aria-label={asset ? "修改资产" : "录入资产"}>
      <div className="drawer-panel">
        <AssetForm asset={asset} meta={meta} onClose={onClose} onSaved={onSaved} focusTargetGoal={focusTargetGoal} initialCategoryId={initialCategoryId} />
      </div>
    </div>
  </ViewportPortal>;
}
