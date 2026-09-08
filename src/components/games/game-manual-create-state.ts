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
  mediaFormat: string;
  acquisitionType: string;
  paidAmountCny: string;
  purchaseDate: string;
  store: string;
  desiredPlatform: string;
  priority: string;
  targetPrice: string;
  targetCurrency: string;
  wishNotes: string;
};

export function createManualGameDraft(): ManualGameDraft {
  return {
    title: "", originalTitle: "", sortTitle: "", description: "", developer: "", publisher: "",
    releaseDate: "", genres: "", playStatus: "BACKLOG", rating: "", notes: "",
    destination: "ownership", platform: "Switch", mediaFormat: "CARTRIDGE", acquisitionType: "PURCHASED",
    paidAmountCny: "", purchaseDate: "", store: "", desiredPlatform: "", priority: "MEDIUM",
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
