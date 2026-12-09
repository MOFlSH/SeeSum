/**
 * 游戏库 / 愿望单列表的 URL 可恢复状态。
 * 纯函数，供客户端组件解析与序列化，独立可测。
 */

import {
  categoryAllowsMediaFormat,
  isMediaFormatAllowed,
  isOtherPlatformFilter,
  normalizePlatformFilterSelection,
  platformBelongsToCategory,
  platformCategoryOf
} from "@/lib/games/platforms";
import type { GamePlatformCategory } from "@/lib/games/types";

export type GameListView = "library" | "history" | "wishlist";

export type GameListSort =
  | "recent_purchase"
  | "total_invested"
  | "current_invested"
  | "rating"
  | "title"
  | "updated"
  | "priority"
  | "target_price"
  | "wish_created";

export type GameViewMode = "grid" | "table";

export type GameListState = {
  view: GameListView;
  category: GamePlatformCategory | "";
  search: string;
  platform: string;
  ownershipStatus: string;
  playStatus: string;
  acquisitionType: string;
  mediaFormat: string;
  store: string;
  genre: string;
  ratingMin: string;
  ratingMax: string;
  sort: GameListSort;
  mode: GameViewMode;
  wishPriority: "" | "HIGH" | "MEDIUM" | "LOW";
  wishPlatform: string;
};

export const DEFAULT_GAME_LIST_STATE: GameListState = {
  view: "library",
  category: "",
  search: "",
  platform: "",
  ownershipStatus: "",
  playStatus: "",
  acquisitionType: "",
  mediaFormat: "",
  store: "",
  genre: "",
  ratingMin: "",
  ratingMax: "",
  sort: "recent_purchase",
  mode: "grid",
  wishPriority: "",
  wishPlatform: ""
};

const VIEWS: GameListView[] = ["library", "history", "wishlist"];
const CATEGORIES: GamePlatformCategory[] = ["console", "pc"];
const SORTS: GameListSort[] = [
  "recent_purchase",
  "total_invested",
  "current_invested",
  "rating",
  "title",
  "updated",
  "priority",
  "target_price",
  "wish_created"
];
const OWNERSHIP_STATUSES = ["ACTIVE", "SOLD", "RETURNED", "ACCESS_ENDED"];
const PLAY_STATUSES = ["BACKLOG", "PLAYING", "FINISHED", "COMPLETED", "PAUSED", "DROPPED", "ARCHIVED"];
const ACQUISITION_TYPES = ["PURCHASED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION", "BORROWED"];
const MEDIA_FORMATS = ["DIGITAL", "CARTRIDGE", "DISC"];
const WISH_PRIORITIES = ["HIGH", "MEDIUM", "LOW"];

function enumOrEmpty(value: string | null, allowed: readonly string[]): string {
  return value && allowed.includes(value) ? value : "";
}

function sortOrDefault(value: string | null): GameListSort {
  return value && (SORTS as string[]).includes(value) ? (value as GameListSort) : DEFAULT_GAME_LIST_STATE.sort;
}

function ratingOrEmpty(value: string | null): string {
  if (!value) return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? String(parsed) : "";
}

export function parseGameListState(searchParams: URLSearchParams): GameListState {
  const viewValue = searchParams.get("view");
  const categoryValue = searchParams.get("category");
  return {
    view: VIEWS.includes(viewValue as GameListView) ? (viewValue as GameListView) : DEFAULT_GAME_LIST_STATE.view,
    category: CATEGORIES.includes(categoryValue as GamePlatformCategory)
      ? (categoryValue as GamePlatformCategory)
      : "",
    search: searchParams.get("search") ?? "",
    platform: searchParams.get("platform") ?? "",
    ownershipStatus: enumOrEmpty(searchParams.get("ownershipStatus"), OWNERSHIP_STATUSES),
    playStatus: enumOrEmpty(searchParams.get("playStatus"), PLAY_STATUSES),
    acquisitionType: enumOrEmpty(searchParams.get("acquisitionType"), ACQUISITION_TYPES),
    mediaFormat: enumOrEmpty(searchParams.get("mediaFormat"), MEDIA_FORMATS),
    store: searchParams.get("store") ?? "",
    genre: searchParams.get("genre") ?? "",
    ratingMin: ratingOrEmpty(searchParams.get("ratingMin")),
    ratingMax: ratingOrEmpty(searchParams.get("ratingMax")),
    sort: sortOrDefault(searchParams.get("sort")),
    mode: searchParams.get("mode") === "table" ? "table" : "grid",
    wishPriority: enumOrEmpty(searchParams.get("wishPriority"), WISH_PRIORITIES) as GameListState["wishPriority"],
    wishPlatform: searchParams.get("wishPlatform") ?? ""
  };
}

/** 序列化为 URL query string（不含 ? 前缀），未设置项不输出。 */
export function serializeGameListState(state: GameListState): string {
  const params = new URLSearchParams();
  if (state.view !== "library") params.set("view", state.view);
  if (state.category) params.set("category", state.category);
  if (state.search) params.set("search", state.search);
  if (state.platform) params.set("platform", state.platform);
  if (state.ownershipStatus) params.set("ownershipStatus", state.ownershipStatus);
  if (state.playStatus) params.set("playStatus", state.playStatus);
  if (state.acquisitionType) params.set("acquisitionType", state.acquisitionType);
  if (state.mediaFormat) params.set("mediaFormat", state.mediaFormat);
  if (state.store) params.set("store", state.store);
  if (state.genre) params.set("genre", state.genre);
  if (state.ratingMin) params.set("ratingMin", state.ratingMin);
  if (state.ratingMax) params.set("ratingMax", state.ratingMax);
  if (state.sort !== "recent_purchase") params.set("sort", state.sort);
  if (state.mode !== "grid") params.set("mode", state.mode);
  if (state.wishPriority) params.set("wishPriority", state.wishPriority);
  if (state.wishPlatform) params.set("wishPlatform", state.wishPlatform);
  return params.toString();
}

export function hasNewGameIntent(query: string): boolean {
  return new URLSearchParams(query).get("new") === "1";
}

export function removeNewGameIntent(query: string): string {
  const params = new URLSearchParams(query);
  params.delete("new");
  return params.toString();
}

/** 列表分页写入 URL，缺省第 1 页不输出。 */
export function parseGameListPage(searchParams: URLSearchParams): number {
  const parsed = Number(searchParams.get("page"));
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * 切换分类时清理不兼容的平台与载体：
 * - 回到全部游戏：清空具体平台，保留搜索、状态等兼容条件；
 * - 主机 / PC：保留仍属于该分类的平台，否则清空平台与载体。
 */
export function withCategory(state: GameListState, category: GamePlatformCategory | ""): GameListState {
  if (!category) {
    return { ...state, category: "", platform: "", wishPlatform: "" };
  }
  const normalized = normalizePlatformFilterSelection(state.platform, state.mediaFormat, category);
  const mediaFormat =
    normalized.platform || !state.mediaFormat || categoryAllowsMediaFormat(category, normalized.mediaFormat)
      ? normalized.mediaFormat
      : "";
  return {
    ...state,
    category,
    platform: normalized.platform,
    mediaFormat,
    wishPlatform:
      state.wishPlatform && !platformBelongsToCategory(state.wishPlatform, category)
        ? ""
        : state.wishPlatform
  };
}

/**
 * 选择具体平台时自动定位分类；未知 / 旧平台保留在全部游戏。
 * 从全部平台选择 Steam 会切到 PC，选择 PS5 会切到主机。
 */
export function withPlatform(
  state: GameListState,
  platform: string,
  kind: "library" | "wishlist"
): GameListState {
  if (!platform) {
    return kind === "library"
      ? { ...state, platform: "" }
      : { ...state, wishPlatform: "" };
  }
  // 「其他 / 未分类」是集合筛选标识，不参与分类推导。
  if (isOtherPlatformFilter(platform)) {
    return kind === "library"
      ? { ...state, platform, category: "" }
      : { ...state, wishPlatform: platform, category: "" };
  }
  const category = platformCategoryOf(platform);
  if (kind === "wishlist") {
    // 同步清理另一视图下可能残留的持有平台，避免切回游戏库时组合冲突。
    const normalized = category
      ? normalizePlatformFilterSelection(state.platform, state.mediaFormat, category)
      : { platform: "", mediaFormat: state.mediaFormat };
    return {
      ...state,
      wishPlatform: platform,
      category: category ?? "",
      platform: normalized.platform,
      mediaFormat: normalized.mediaFormat
    };
  }
  const mediaFormat =
    state.mediaFormat && !isMediaFormatAllowed(platform, state.mediaFormat) ? "" : state.mediaFormat;
  return {
    ...state,
    platform,
    category: category ?? "",
    mediaFormat,
    wishPlatform:
      state.wishPlatform && category && !platformBelongsToCategory(state.wishPlatform, category)
        ? ""
        : state.wishPlatform
  };
}
