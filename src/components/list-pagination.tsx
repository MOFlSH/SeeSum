"use client";

export function ListPagination({ page, pageSize, total, loading, onChange }: {
  page: number;
  pageSize: number;
  total: number;
  loading: boolean;
  onChange: (page: number) => void;
}) {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  return (
    <nav className="list-pagination" aria-label="列表分页">
      <span className="muted" aria-live="polite">共 {total} 条，第 {page} / {pages} 页</span>
      <div className="button-row">
        <button className="btn secondary" type="button" disabled={loading || page <= 1} onClick={() => onChange(page - 1)}>上一页</button>
        <button className="btn secondary" type="button" disabled={loading || page >= pages} onClick={() => onChange(page + 1)}>下一页</button>
      </div>
    </nav>
  );
}
