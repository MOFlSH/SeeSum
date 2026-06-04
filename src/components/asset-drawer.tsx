"use client";

import { Icon } from "@/components/icon";
import { AssetForm } from "./asset-form";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
  focusTargetGoal?: boolean;
};

export function AssetDrawer({ asset, meta, onClose, onSaved, focusTargetGoal = false }: Props) {
  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label={asset ? "修改资产" : "录入资产"}>
      <div className="drawer-panel">
        <AssetForm asset={asset} meta={meta} onClose={onClose} onSaved={onSaved} focusTargetGoal={focusTargetGoal} />
      </div>
    </div>
  );
}
