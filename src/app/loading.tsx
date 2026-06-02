import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div className="dashboard-layout" style={{ padding: 28, gap: 20 }}>
      <div className="dashboard-main" style={{ display: "flex", flexDirection: "column", gap: 26 }}>
        <div className="overview-hero" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <Skeleton className="text short" style={{ width: 120 }} />
          <Skeleton className="heading" style={{ width: 220, height: 40 }} />
        </div>
        <div className="overview-main" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Skeleton className="metric" />
          <Skeleton className="metric" />
        </div>
        <Skeleton className="chart" />
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Skeleton className="text" style={{ width: 160 }} />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton-row inline">
              <Skeleton className="cover" />
              <div className="skeleton-row" style={{ flex: 1 }}>
                <Skeleton className="text medium" />
                <Skeleton className="text short" />
              </div>
              <Skeleton className="pill" />
            </div>
          ))}
        </div>
      </div>
      <div style={{ width: 340, display: "flex", flexDirection: "column", gap: 16 }}>
        <Skeleton className="card" style={{ height: 200 }} />
        <Skeleton className="card" style={{ height: 160 }} />
        <Skeleton className="card" style={{ height: 120 }} />
      </div>
    </div>
  );
}
