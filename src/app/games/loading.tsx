import { Skeleton } from "@/components/skeleton";

export default function GamesLoading() {
  return (
    <section className="game-library-shell">
      <div className="card game-library-head">
        <div className="game-library-summary">
          {[0, 1, 2, 3].map((i) => (
            <div className="game-library-summary-item" key={i}>
              <Skeleton style={{ width: "60%", height: 12 }} />
              <Skeleton style={{ width: "80%", height: 20 }} />
            </div>
          ))}
        </div>
      </div>
      <div className="card game-library-toolbar">
        <Skeleton style={{ width: 240, height: 34 }} />
        <Skeleton style={{ width: 110, height: 34 }} />
        <Skeleton style={{ width: 110, height: 34 }} />
        <Skeleton style={{ width: 110, height: 34 }} />
      </div>
      <div className="game-library-grid">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div className="card game-library-card" key={i}>
            <Skeleton style={{ width: "100%", aspectRatio: "16 / 10" }} />
            <div style={{ padding: "12px 0 2px", display: "flex", flexDirection: "column", gap: 10 }}>
              <Skeleton style={{ width: "70%", height: 16 }} />
              <Skeleton style={{ width: "40%", height: 14 }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
