const sourceLabels: Record<string, string> = {
  steam: "Steam",
  rawg: "RAWG",
  igdb: "IGDB",
  indienova: "indienova",
  nlib: "Nintendo Switch",
  manual: "手动记录"
};

export function gameSourceLabel(source: string) {
  const normalized = source.trim();
  return sourceLabels[normalized.toLowerCase()] ?? (normalized || "外部来源");
}

export function trustedExternalUrl(value?: string | null) {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function compactExternalId(value?: string | null, maxLength = 28) {
  const normalized = value?.trim() ?? "";
  if (normalized.length <= maxLength) return normalized;
  const tailLength = Math.max(6, maxLength - 4);
  return `${normalized.slice(0, 3)}…${normalized.slice(-tailLength)}`;
}
