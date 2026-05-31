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
    <div className={`asset-cover asset-cover-${size}`}>
      {src ? (
        <img src={src} alt={name} />
      ) : (
        <div className="asset-cover-fallback">
          <Icon name={categoryIcon(categoryName)} size={size === "thumb" ? 22 : size === "large" ? 42 : 34} />
        </div>
      )}
    </div>
  );
}
