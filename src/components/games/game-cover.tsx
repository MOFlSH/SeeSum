"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { proxiedCoverUrl } from "@/lib/cover-proxy";

type GameCoverSize = "card" | "detail" | "preview" | "thumb";

/**
 * 游戏封面贴纸：完整显示原图（contain）、细白描边、轻微倾斜与弱阴影。
 * 与实物资产 AssetCover 共享视觉语言，但保留游戏卡片的 16:10 展示节奏，
 * 不套用资产封面固定的 96px 方形尺寸。
 */
export function GameCover({
  src,
  title,
  size = "card",
  className = "",
  fallbackIcon = "gamepad",
  eager = false
}: {
  src?: string | null;
  title: string;
  size?: GameCoverSize;
  className?: string;
  fallbackIcon?: string;
  eager?: boolean;
}) {
  const cover = proxiedCoverUrl(src);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(cover) && failedUrl !== cover;
  const iconSize = size === "detail" ? 52 : size === "preview" || size === "thumb" ? 22 : 30;

  return (
    <div className={`game-cover game-cover-${size} ${className}`.trim()}>
      {showImage ? (
        <img
          className="game-cover-image"
          src={cover ?? undefined}
          alt={title}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailedUrl(cover)}
        />
      ) : (
        <div className="game-cover-fallback" aria-hidden="true">
          <Icon name={fallbackIcon} size={iconSize} />
        </div>
      )}
    </div>
  );
}