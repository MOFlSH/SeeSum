import type { Location } from "./types";

export type LocationAsset = {
  id: string; name: string; assetCode: string; status: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  price: number; coverImage?: string | null; locationId?: string | null; category?: { name: string } | null;
};
export type LocationOverview = {
  locations: Location[];
  summary: { locationCount: number; usedLocationCount: number; unsetAssetCount: number; locatedAssetValue: number };
};
export type LocationAssetPage = { assets: LocationAsset[]; total: number; page: number; pageSize: number };
