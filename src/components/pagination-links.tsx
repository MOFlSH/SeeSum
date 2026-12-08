import Link from "next/link";

export function PaginationLinks({ page, pageSize, total, path, params }: {
  page: number; pageSize: number; total: number; path: string; params: Record<string, string | string[] | undefined>;
}) {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  const href = (next: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && key !== "page") query.set(key, Array.isArray(value) ? value[0] : value);
    }
    query.set("page", String(next));
    return `${path}?${query}`;
  };
  return <nav className="list-pagination" aria-label="列表分页">
    <span className="muted">共 {total} 条，第 {page} / {pages} 页</span>
    <div className="button-row">
      {page > 1 ? <Link className="btn secondary" href={href(page - 1)}>上一页</Link> : <span className="btn secondary" aria-disabled="true">上一页</span>}
      {page < pages ? <Link className="btn secondary" href={href(page + 1)}>下一页</Link> : <span className="btn secondary" aria-disabled="true">下一页</span>}
    </div>
  </nav>;
}
