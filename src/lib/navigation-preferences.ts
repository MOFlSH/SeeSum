export const sidebarCollapsedStorageKey = "seesum-sidebar-collapsed";

export function parseSidebarCollapsed(value: string | null): boolean {
  return value === "true";
}
