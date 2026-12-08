"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { Icon } from "@/components/icon";
import { useDialogFocus } from "@/components/use-dialog-focus";
import { SubscriptionForm } from "./subscription-form";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
};

export function SubscriptionDrawer({ asset, meta, onClose, onSaved }: Props) {
  const dialogRef = useDialogFocus<HTMLDivElement>({ onClose });

  return <ViewportPortal>
    <div ref={dialogRef} className="drawer" role="dialog" aria-modal="true" aria-label={asset ? "修改软件服务" : "新增软件服务"}>
      <div className="drawer-panel">
        <SubscriptionForm asset={asset} meta={meta} onClose={onClose} onSaved={onSaved} />
      </div>
    </div>
  </ViewportPortal>;
}
