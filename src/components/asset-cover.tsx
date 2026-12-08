"use client";

import { Icon } from "@/components/icon";
import { categoryIcon } from "@/lib/category-icons";

type AssetCoverProps = {
  src?: string | null;
  name: string;
  categoryName?: string | null;
  size?: "card" | "thumb" | "large";
};

export function AssetCover({ src, name, categoryName, size = "card" }: AssetCoverProps) {
  return (
    <div className={`asset-cover asset-cover-${size} ${src ? "asset-cover-sticker" : "asset-cover-clean"}`}>
      {src ? (
        <img src={src} alt={name} className="sticker-image" loading="lazy" decoding="async" />
      ) : (
        <div className="asset-cover-fallback-clean">
          <Icon name={categoryIcon(categoryName)} size={size === "thumb" ? 24 : size === "large" ? 56 : 42} />
        </div>
      )}
    </div>
  );
}
