import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Skeleton className="heading" style={{ width: 120 }} />
        <Skeleton className="pill" style={{ width: 100, height: 36 }} />
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <Skeleton style={{ width: 260, height: 36, borderRadius: 999 }} />
        <Skeleton className="pill" style={{ width: 72, height: 36 }} />
        <Skeleton className="pill" style={{ width: 72, height: 36 }} />
        <Skeleton className="pill" style={{ width: 72, height: 36 }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 14 }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="card" style={{ height: 240 }} />
        ))}
      </div>
    </div>
  );
}
