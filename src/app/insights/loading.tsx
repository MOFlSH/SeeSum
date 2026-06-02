import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <Skeleton className="heading" style={{ width: 80 }} />
        <Skeleton className="heading" style={{ width: 80 }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 14 }}>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="card" style={{ height: 200 }} />
        ))}
      </div>
      <Skeleton className="chart" />
      <div className="skeleton-grid cols-2">
        <Skeleton className="card" style={{ height: 300 }} />
        <Skeleton className="card" style={{ height: 300 }} />
      </div>
    </div>
  );
}
