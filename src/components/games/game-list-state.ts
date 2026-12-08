/**
 * 游戏库 / 愿望单列表的 URL 可恢复状态。
 * 纯函数，供客户端组件解析与序列化，独立可测。
 */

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
  return {
    view: VIEWS.includes(viewValue as GameListView) ? (viewValue as GameListView) : DEFAULT_GAME_LIST_STATE.view,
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
