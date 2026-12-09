import { Icon } from "@/components/icon";
import {
  findGamePlatform,
  platformDisplayLabel,
  platformShortLabel,
  type GamePlatformBrand
} from "@/lib/games/platforms";

const BRAND_ICONS: Record<GamePlatformBrand, string | null> = {
  nintendo: "switch-fill",
  playstation: "playstation-fill",
  xbox: "xbox-fill",
  steam: "steam-fill",
  epic: null,
  gog: null,
  appstore: "app-store-fill",
  other: "gamepad-line"
};

/** 平台颜色独立于应用主题；历史别名沿用平台目录的归一化规则。 */
export function GamePlatformBadge({
  platform,
  fullName = false,
  variant = "badge"
}: {
  platform: string;
  fullName?: boolean;
  variant?: "badge" | "text";
}) {
  const brand = findGamePlatform(platform)?.brand ?? "other";
  const icon = BRAND_ICONS[brand];

  return (
    <span
      className={`game-platform-badge ${variant === "badge" ? "pill" : "game-platform-text"}`}
      data-platform-brand={brand}
    >
      {icon ? (
        <Icon name={icon} size={14} />
      ) : (
        <span className={`game-platform-icon game-platform-icon-${brand}`} aria-hidden="true" />
      )}
      <span>{fullName ? platformDisplayLabel(platform) : platformShortLabel(platform)}</span>
    </span>
  );
}
