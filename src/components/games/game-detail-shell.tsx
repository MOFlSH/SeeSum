"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { GameDetailActions } from "@/components/games/game-detail-actions";
import { GameOwnershipCard } from "@/components/games/game-ownership-card";
import { GameAddOnDrawer } from "@/components/games/game-add-on-drawer";
import { currency, dateText, gameAddOnTypeLabel, gamePlayStatusLabel } from "@/lib/format";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { GameDTO, GameOwnershipDTO } from "@/lib/games/types";

function playStatusClass(status: string) {
  switch (status) {
    case "PLAYING": return "playing";
    case "FINISHED":
    case "COMPLETED": return "finished";
    case "BACKLOG": return "backlog";
    case "PAUSED":
    case "DROPPED": return "paused";
    case "ARCHIVED": return "archived";
    default: return "";
  }
}

function AddOnList({
  game,
  ownership,
  onAdd,
  onToast
}: {
  game: GameDTO;
  ownership: GameOwnershipDTO;
  onAdd: () => void;
  onToast: (message: string) => void;
}) {
  const router = useRouter();
  const activeAddOns = ownership.addOns.filter((a) => !a.deletedAt);

  async function softDeleteAddOn(addOnId: string) {
    const res = await fetch(`/api/games/${game.id}/ownerships/${ownership.id}/addons/${addOnId}`, {
      method: "DELETE"
    });
    if (!res.ok) {
      onToast("删除失败，请稍后再试。");
      return;
    }
    onToast("追加消费已移除");
    router.refresh();
  }

  return (
    <div className="game-addon-group">
      <div className="game-addon-group-head">
        <span className="eyebrow">追加消费（{activeAddOns.length}）</span>
        <button className="btn small" type="button" onClick={onAdd}>
          <Icon name="add-line" size="tag" />记录追加消费
        </button>
      </div>
      {activeAddOns.length === 0 ? (
        <div className="muted game-addon-group-empty">暂无 DLC / 季票 / 扩展包 / 内购记录</div>
      ) : (
        <div className="game-addon-group-list">
          {activeAddOns.map((addOn) => (
            <div className="game-addon-row" key={addOn.id}>
              <div className="game-addon-row-main">
                <strong>{addOn.name}</strong>
                <div className="game-addon-row-meta">
                  {addOn.type && <span className="pill">{gameAddOnTypeLabel[addOn.type] ?? addOn.type}</span>}
                  {addOn.purchaseDate && <span>{dateText(addOn.purchaseDate)}</span>}
                  {addOn.purchaseChannel && <span>{addOn.purchaseChannel}</span>}
                  {addOn.originalAmount != null && <span>原币 {addOn.originalAmount} {addOn.originalCurrency ?? ""}</span>}
                  <span className={`pill ${addOn.includeInCost ? "green" : "gray"}`}>
                    {addOn.includeInCost ? "计入成本" : "不计入"}
                  </span>
                </div>
              </div>
              <div className="game-addon-row-side">
                <strong>{currency(addOn.paidAmountCny)}</strong>
                <button className="btn small" type="button" onClick={() => softDeleteAddOn(addOn.id)} aria-label="删除追加消费">
                  <Icon name="delete-bin-line" size="tag" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function GameDetailShell({ game }: { game: GameDTO }) {
  const [toast, setToast] = useState("");
  const [addOnTarget, setAddOnTarget] = useState<GameOwnershipDTO | null>(null);
  const cover = proxiedCoverUrl(game.coverImage);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  const summary = game.summary;

  return (
    <section className="asset-detail-page game-detail-page">
      <div className="asset-hero card refined-detail-hero game-hero">
        <div className="refined-detail-toolbar game-hero-toolbar">
          <Link className="asset-back-link" href="/games">
            <Icon name="arrow-left" size="card" />返回游戏库
          </Link>
          <GameDetailActions game={game} onToast={showToast} />
        </div>
        <div className="asset-hero-main game-hero-main">
          <div className="asset-cover-large game-hero-cover">
            {cover ? (
              <img src={cover} alt={game.title} />
            ) : (
              <div className="game-hero-cover-fallback">
                <Icon name="gamepad" size={56} />
              </div>
            )}
          </div>
          <div className="asset-hero-copy game-hero-copy">
            <div className="refined-detail-kicker game-hero-kicker">
              <div className="asset-hero-badges">
                <span className={`pill green game-status-badge ${playStatusClass(game.playStatus)}`}>
                  {gamePlayStatusLabel[game.playStatus] ?? game.playStatus}
                </span>
                {summary.platforms.map((platform) => (
                  <span className="pill" key={platform}>{platform}</span>
                ))}
                {game.rating != null && <span className="pill">{game.rating.toFixed(1)} / 10</span>}
              </div>
              <span className="game-hero-id">{game.id.slice(-8).toUpperCase()}</span>
            </div>
            <h1>{game.title}</h1>
            {game.originalTitle && <p className="game-hero-original-title">{game.originalTitle}</p>}
            <p className="game-hero-description">{game.description ?? "没有关于此游戏的描述。"}</p>
            <div className="asset-hero-meta">
              {game.developer && <span><Icon name="building-line" size="tag" />{game.developer}</span>}
              {game.publisher && <span><Icon name="building-2-line" size="tag" />{game.publisher}</span>}
              {game.releaseDate && <span><Icon name="calendar-line" size="tag" />发售 {dateText(game.releaseDate)}</span>}
            </div>
          </div>
        </div>
      </div>

      <div className="asset-metrics-grid refined-metrics-grid game-metrics-grid">
        <div className="card metric-card refined-metric-card featured">
          <div className="refined-metric-label"><span><Icon name="wallet-3" size="tag" /></span><div className="metric-label">累计投入</div></div>
          <div className="metric-value">{currency(summary.totalInvested)}</div>
          <p>含本体与计入成本的追加消费</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="funds" size="tag" /></span><div className="metric-label">当前持有投入</div></div>
          <div className="metric-value">{currency(summary.currentInvested)}</div>
          <p>仅 ACTIVE 持有版本</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="refund-line" size="tag" /></span><div className="metric-label">累计回收</div></div>
          <div className="metric-value">{currency(summary.recovered)}</div>
          <p>已卖出版本回收合计</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="line-chart-line" size="tag" /></span><div className="metric-label">历史真实成本</div></div>
          <div className="metric-value">{currency(summary.realCost)}</div>
          <p>累计投入 − 累计回收，允许为负</p>
        </div>
      </div>

      <div className="asset-detail-tabs refined-detail-tabs game-detail-tabs">
        <nav className="asset-detail-tab-list" aria-label="游戏详情">
          <a className="asset-detail-tab" href="#game-ownerships"><Icon name="gamepad" size="tag" />持有版本</a>
          <a className="asset-detail-tab" href="#game-external-data"><Icon name="links" size="tag" />外部数据</a>
          {game.notes && <a className="asset-detail-tab" href="#game-notes"><Icon name="sticky-note" size="tag" />备注</a>}
        </nav>
      </div>

      <section className="card asset-detail-section game-detail-section" id="game-ownerships">
        <div className="asset-section-head">
          <div>
            <span className="eyebrow">Ownerships</span>
            <h2>持有版本（{summary.allOwnershipCount}）</h2>
          </div>
        </div>
        {game.ownerships.length === 0 ? (
          <div className="empty">还没有持有版本。点击右上角「新增持有版本」记录平台 / 载体 / 金额。</div>
        ) : (
          <div className="game-ownership-list">
            {game.ownerships.map((ownership) => (
              <div key={ownership.id} className="game-ownership-block">
                <GameOwnershipCard game={game} ownership={ownership} onToast={showToast} />
                <AddOnList
                  game={game}
                  ownership={ownership}
                  onAdd={() => setAddOnTarget(ownership)}
                  onToast={showToast}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card asset-detail-section game-detail-section" id="game-external-data">
        <div className="asset-section-head">
          <div>
            <span className="eyebrow">External Data</span>
            <h2>外部数据</h2>
          </div>
        </div>
        {game.externalLinks.length === 0 ? (
          <div className="muted">暂无外部数据来源。</div>
        ) : (
          <div className="asset-info-grid">
            {game.externalLinks.map((link) => (
              <div className="asset-info-item" key={link.id}>
                <span>{link.source}</span>
                <strong>
                  {link.url ? (
                    <a href={link.url} target="_blank" rel="noreferrer">{link.externalId ?? link.url}</a>
                  ) : (
                    link.externalId ?? "-"
                  )}
                </strong>
              </div>
            ))}
          </div>
        )}
      </section>

      {game.notes && (
        <section className="card asset-detail-section game-detail-section" id="game-notes">
          <div className="asset-section-head">
            <div>
              <span className="eyebrow">Notes</span>
              <h2>备注</h2>
            </div>
          </div>
          <div className="asset-notes">{game.notes}</div>
        </section>
      )}

      {addOnTarget && (
        <GameAddOnDrawer
          gameId={game.id}
          ownershipId={addOnTarget.id}
          onClose={() => setAddOnTarget(null)}
          onToast={showToast}
        />
      )}
      {toast && <div className="game-library-toast" role="status">{toast}</div>}
    </section>
  );
}
