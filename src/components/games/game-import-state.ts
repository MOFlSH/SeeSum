import {
  defaultMediaFormatForPlatform,
  normalizeSelectablePlatform,
  platformGroupOf
} from "@/lib/games/platforms";
import type { GamePlatformCategory, GamePlatformGroup } from "@/lib/games/types";

/**
 * 搜索导入的平台初始状态。
 * - 有具体平台筛选时预填平台与默认载体；
 * - 只有分类上下文时预选分类，具体平台必须由用户选择；
 * - 无上下文时不默认 Steam，避免搜索结果替用户决定持有平台。
 */
export type ImportPlatformDraft = {
  platform: string;
  category: GamePlatformGroup | "";
  mediaFormat: string;
};

export function createImportPlatformDraft({
  initialPlatform = "",
  initialCategory = ""
}: {
  initialPlatform?: string;
  initialCategory?: GamePlatformCategory | "";
} = {}): ImportPlatformDraft {
  const platform = normalizeSelectablePlatform(initialPlatform).trim();
  const category = platform ? platformGroupOf(platform) : initialCategory;
  return {
    platform,
    category,
    mediaFormat: platform ? defaultMediaFormatForPlatform(platform) : ""
  };
}