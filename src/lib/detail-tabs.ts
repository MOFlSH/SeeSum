export type SubscriptionDetailTab = "overview" | "bills" | "docs";

const subscriptionTabs: readonly SubscriptionDetailTab[] = ["overview", "bills", "docs"];

export function subscriptionTabFromHash(hash: string | null | undefined): SubscriptionDetailTab {
  const value = (hash ?? "").replace(/^#/, "");
  return subscriptionTabs.includes(value as SubscriptionDetailTab) ? value as SubscriptionDetailTab : "overview";
}

export function subscriptionTabHash(tab: SubscriptionDetailTab) {
  return `#${tab}`;
}
