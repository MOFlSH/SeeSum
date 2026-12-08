import {
  gameAcquisitionTypeLabel,
  gameMediaFormatV2Label,
  gameOwnershipStatusLabel,
  gamePlayStatusLabel
} from "@/lib/format";
import type {
  GameAcquisitionType,
  GameMediaFormat,
  GameOwnershipStatus,
  GamePlayStatus,
  GameWishPriority
} from "@/lib/games/types";

export const GAME_PLAY_STATUSES = [
  "BACKLOG",
  "PLAYING",
  "FINISHED",
  "COMPLETED",
  "PAUSED",
  "DROPPED",
  "ARCHIVED"
] as const;

export const GAME_OWNERSHIP_STATUSES = ["ACTIVE", "SOLD", "RETURNED", "ACCESS_ENDED"] as const;

export const GAME_ACQUISITION_TYPES = [
  "PURCHASED",
  "FREE_CLAIM",
  "GIFT",
  "SUBSCRIPTION",
  "BORROWED"
] as const;

export const GAME_MEDIA_FORMATS = ["DIGITAL", "CARTRIDGE", "DISC"] as const;

export const GAME_WISH_PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;

export type GameOption<T extends string> = { value: T; label: string };

export const gamePlayStatusOptions: GameOption<(typeof GAME_PLAY_STATUSES)[number]>[] =
  GAME_PLAY_STATUSES.map((value) => ({
    value,
    label: gamePlayStatusLabel[value]
  }));

export const gameOwnershipStatusOptions: GameOption<(typeof GAME_OWNERSHIP_STATUSES)[number]>[] =
  GAME_OWNERSHIP_STATUSES.map((value) => ({ value, label: gameOwnershipStatusLabel[value] }));

export const gameAcquisitionTypeOptions: GameOption<(typeof GAME_ACQUISITION_TYPES)[number]>[] =
  GAME_ACQUISITION_TYPES.map((value) => ({ value, label: gameAcquisitionTypeLabel[value] }));

export const gameMediaFormatOptions: GameOption<(typeof GAME_MEDIA_FORMATS)[number]>[] =
  GAME_MEDIA_FORMATS.map((value) => ({
    value,
    label: gameMediaFormatV2Label[value]
  }));

export const gameWishPriorityOptions: GameOption<(typeof GAME_WISH_PRIORITIES)[number]>[] =
  GAME_WISH_PRIORITIES.map((value) => ({
    value,
    label: value === "HIGH" ? "高" : value === "MEDIUM" ? "中" : "低"
  }));
