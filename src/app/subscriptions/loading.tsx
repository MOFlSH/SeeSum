import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Skeleton className="heading" style={{ width: 140 }} />
        <Skeleton className="pill" style={{ width: 120, height: 36 }} />
      </div>
      <div className="skeleton-grid cols-2" style={{ marginTop: 4 }}>
        <Skeleton className="metric" />
        <Skeleton className="metric" />
      </div>
      <Skeleton className="card" style={{ height: 180 }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 14 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="card" style={{ height: 240 }} />
        ))}
      </div>
    </div>
  );
}
