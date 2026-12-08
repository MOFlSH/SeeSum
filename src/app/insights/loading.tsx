import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div className="statistics-loading">
      <div className="statistics-loading-title">
        <Skeleton className="heading" style={{ width: 120 }} />
      </div>
      <div className="statistics-loading-tabs">
        <Skeleton className="pill" style={{ width: 64 }} />
        <Skeleton className="pill" style={{ width: 64 }} />
        <Skeleton className="pill" style={{ width: 64 }} />
        <Skeleton className="pill" style={{ width: 64 }} />
      </div>
      <div className="statistics-loading-kpis">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="card" style={{ height: 110 }} />
        ))}
      </div>
      <Skeleton className="card" style={{ height: 320 }} />
      <div className="statistics-loading-grid">
        <Skeleton className="card" style={{ height: 260 }} />
        <Skeleton className="card" style={{ height: 260 }} />
      </div>
    </div>
  );
}
