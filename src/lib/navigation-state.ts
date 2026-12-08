export type NavigationEntry = { href: string };

/** Resolve the single sidebar section that should be highlighted for a route. */
export function resolveActiveNavHref(
  pathname: string,
  section: string | null,
  entries: readonly NavigationEntry[]
) {
  if (pathname.startsWith("/assets/") && section === "subscriptions") {
    return "/subscriptions";
  }

  return entries.find((entry) => pathname === entry.href || (entry.href !== "/" && pathname.startsWith(entry.href)))?.href ?? null;
}
