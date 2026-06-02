"use client";

import { Icon } from "@/components/icon";
import { SubscriptionForm } from "./subscription-form";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
};

export function SubscriptionDrawer({ asset, meta, onClose, onSaved }: Props) {
  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label={asset ? "修改软件服务" : "新增软件服务"}>
      <div className="drawer-panel">
        <div className="page-head">
          <div>
            <div className="eyebrow">{asset ? "修改软件服务" : "新增软件服务"}</div>
            <h1>订阅与买断服务</h1>
          </div>
          <button className="btn secondary" onClick={onClose} type="button">
            <Icon name="close" size="card" />关闭
          </button>
        </div>
        <SubscriptionForm asset={asset} meta={meta} onClose={onClose} onSaved={onSaved} />
      </div>
    </div>
  );
}
