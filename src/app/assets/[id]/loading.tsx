import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26, maxWidth: 1320, margin: "0 auto" }}>
      <div className="asset-hero" style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 28, alignItems: "start" }}>
        <Skeleton style={{ width: 160, height: 160, borderRadius: 22 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Skeleton className="text short" style={{ width: 100 }} />
          <Skeleton className="heading" style={{ width: 260, height: 34 }} />
          <div className="skeleton-row inline">
            <Skeleton className="pill" />
            <Skeleton className="pill" style={{ width: 100 }} />
            <Skeleton className="pill" style={{ width: 90 }} />
          </div>
          <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
            <Skeleton className="text" style={{ width: 120 }} />
            <Skeleton className="text" style={{ width: 140 }} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Skeleton className="pill" style={{ width: 90, height: 36 }} />
          <Skeleton className="pill" style={{ width: 36, height: 36 }} />
        </div>
      </div>
      <div className="asset-metrics-grid" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="metric" />
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <Skeleton style={{ width: "100%", height: 44, borderRadius: 16 }} />
        <Skeleton className="card" style={{ height: 320 }} />
      </div>
    </div>
  );
}
