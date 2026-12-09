export const GAME_ADD_ON_ACQUISITION_TYPES = [
  "PURCHASED", "VERSION_INCLUDED", "PASS_INCLUDED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION"
] as const;

export type GameAddOnAcquisitionType = typeof GAME_ADD_ON_ACQUISITION_TYPES[number];

export const gameAddOnAcquisitionLabel: Record<GameAddOnAcquisitionType, string> = {
  PURCHASED: "单独购买",
  VERSION_INCLUDED: "版本包含",
  PASS_INCLUDED: "季票包含",
  FREE_CLAIM: "免费领取",
  GIFT: "获赠",
  SUBSCRIPTION: "会员权益"
};

export function normalizeAddOnAcquisition(value: string | null | undefined): GameAddOnAcquisitionType | null {
  return GAME_ADD_ON_ACQUISITION_TYPES.includes(value as GameAddOnAcquisitionType)
    ? value as GameAddOnAcquisitionType
    : null;
}

/** 来源已明确且没有单独付款的内容；旧记录不推测来源。 */
export function isNoChargeAddOn(value: string | null | undefined): boolean {
  return normalizeAddOnAcquisition(value) !== null && value !== "PURCHASED";
}
