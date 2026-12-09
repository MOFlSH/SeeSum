import { defaultMediaFormatForPlatform, normalizeSelectablePlatform, platformCategoryOf } from "@/lib/games/platforms";
import type { GamePlatformCategory, GamePlatformGroup } from "@/lib/games/types";

export type ManualGameDestination = "ownership" | "wishlist";

export type ManualGameDraft = {
  title: string;
  originalTitle: string;
  sortTitle: string;
  description: string;
  developer: string;
  publisher: string;
  releaseDate: string;
  genres: string;
  playStatus: string;
  rating: string;
  notes: string;
  destination: ManualGameDestination;
  platform: string;
  platformCategory: GamePlatformGroup | "";
  mediaFormat: string;
  acquisitionType: string;
  paidAmountCny: string;
  purchaseDate: string;
  store: string;
  desiredPlatform: string;
  wishCategory: GamePlatformGroup | "";
  priority: string;
  targetPrice: string;
  targetCurrency: string;
  wishNotes: string;
};

export type ManualGameContext = {
  platform?: string;
  category?: GamePlatformCategory | "";
};

export function createManualGameDraft(context: ManualGameContext = {}): ManualGameDraft {
  // 集合筛选标识不能成为新记录的平台；保持空值等待用户选择。
  const platform = normalizeSelectablePlatform(context.platform).trim();
  const category = platform ? platformCategoryOf(platform) ?? "" : context.category ?? "";
  return {
    title: "", originalTitle: "", sortTitle: "", description: "", developer: "", publisher: "",
    releaseDate: "", genres: "", playStatus: "BACKLOG", rating: "", notes: "",
    destination: "ownership", platform, platformCategory: category,
    mediaFormat: platform ? defaultMediaFormatForPlatform(platform) : "",
    acquisitionType: "PURCHASED",
    paidAmountCny: "", purchaseDate: "", store: "",
    desiredPlatform: platform, wishCategory: category, priority: "MEDIUM",
    targetPrice: "", targetCurrency: "", wishNotes: ""
  };
}

export function updateManualGameDraft(draft: ManualGameDraft, changes: Partial<ManualGameDraft>): ManualGameDraft {
  return { ...draft, ...changes };
}

const nullableText = (value: string) => value.trim() || null;
const nullableNumber = (value: string) => value.trim() === "" ? null : Number(value);

export function buildManualCreatePayload(draft: ManualGameDraft) {
  return {
    catalog: {
      title: draft.title.trim(),
      originalTitle: nullableText(draft.originalTitle),
      sortTitle: nullableText(draft.sortTitle),
      description: nullableText(draft.description),
      developer: nullableText(draft.developer),
      publisher: nullableText(draft.publisher),
      releaseDate: nullableText(draft.releaseDate),
      genres: nullableText(draft.genres),
      playStatus: draft.playStatus,
      rating: nullableNumber(draft.rating),
      notes: nullableText(draft.notes)
    },
    destination: draft.destination,
    ownership: draft.destination === "ownership" ? {
      platform: draft.platform,
      mediaFormat: draft.mediaFormat,
      acquisitionType: draft.acquisitionType,
      paidAmountCny: nullableNumber(draft.paidAmountCny),
      purchaseDate: nullableText(draft.purchaseDate),
      store: nullableText(draft.store)
    } : undefined,
    wish: draft.destination === "wishlist" ? {
      desiredPlatform: nullableText(draft.desiredPlatform),
      priority: draft.priority,
      targetPrice: nullableNumber(draft.targetPrice),
      targetCurrency: nullableText(draft.targetCurrency),
      notes: nullableText(draft.wishNotes)
    } : undefined
  };
}
