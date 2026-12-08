export type Pagination = { page: number; pageSize: number };

export function parsePagination(params: URLSearchParams): Pagination | null {
  if (!params.has("page")) return null;
  const positive = (value: string | null, fallback: number) => {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 ? n : fallback;
  };
  return { page: positive(params.get("page"), 1), pageSize: Math.min(100, positive(params.get("pageSize"), 48)) };
}

export function paginate<T>(items: readonly T[], pagination: Pagination) {
  const total = items.length;
  const page = Math.min(pagination.page, Math.max(1, Math.ceil(total / pagination.pageSize)));
  const start = (page - 1) * pagination.pageSize;
  return { items: items.slice(start, start + pagination.pageSize), total, page, pageSize: pagination.pageSize };
}
