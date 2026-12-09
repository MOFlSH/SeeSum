"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { GameCover } from "@/components/games/game-cover";
import { GameDetailActions } from "@/components/games/game-detail-actions";
import { GameOwnershipCard } from "@/components/games/game-ownership-card";
import { GameAddOnDrawer } from "@/components/games/game-add-on-drawer";
import { GameAddOnRefundDrawer } from "@/components/games/game-add-on-refund-drawer";
import { GameAddOnList } from "@/components/games/game-add-on-list";
import { GameNlibScrapeDrawer } from "@/components/games/game-nlib-scrape-drawer";
import { currency, dateText, gamePlayStatusLabel } from "@/lib/format";
import { GamePlatformBadge } from "@/components/games/game-platform-badge";
import { samePlatform } from "@/lib/games/platforms";
import { compactExternalId, gameSourceLabel, trustedExternalUrl } from "@/lib/game-source";
import type { GameAddOnDTO, GameDTO } from "@/lib/games/types";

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

export function GameDetailShell({ game, backHref = "/games" }: { game: GameDTO; backHref?: string }) {
  const router = useRouter();
  const [toast, setToast] = useState("");
  const [nlibOpen, setNlibOpen] = useState(false);
  const [addOnTarget, setAddOnTarget] = useState<{ ownershipId: string; addOn?: GameAddOnDTO; parentAddOnId?: string } | null>(null);
  const [refundTarget, setRefundTarget] = useState<{ ownershipId: string; addOnId: string } | null>(null);
  const refundAddOn = refundTarget ? game.ownerships.find((item) => item.id === refundTarget.ownershipId)?.addOns.find((item) => item.id === refundTarget.addOnId && !item.deletedAt) : null;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const midnight = new Date(); midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(() => { router.refresh(); schedule(); }, midnight.getTime() - Date.now() + 1000);
    };
    const refreshVisible = () => { if (document.visibilityState === "visible") router.refresh(); };
    schedule(); document.addEventListener("visibilitychange", refreshVisible);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", refreshVisible); };
  }, [router]);
  const [syncingMetadata, setSyncingMetadata] = useState(false);
  const [metadataSyncError, setMetadataSyncError] = useState("");

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  const summary = game.summary;
  const syncableLink = game.externalLinks.find((link) => link.externalId && link.source.toLowerCase() !== "manual");
  const supportsSwitchScrape = [
    ...game.ownerships.map((ownership) => ownership.platform),
    game.wish?.desiredPlatform ?? ""
  ].some((platform) => samePlatform(platform, "Switch") || samePlatform(platform, "Switch 2"));

  async function syncMetadata() {
    if (!syncableLink || syncingMetadata) return;
    setSyncingMetadata(true);
    setMetadataSyncError("");
    try {
      const response = await fetch(`/api/games/${game.id}/sync-metadata`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: syncableLink.source, externalId: syncableLink.externalId })
      });
      const body = await response.json().catch(() => null) as { error?: unknown } | null;
      if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "外部数据同步失败，请稍后重试。");
      showToast(`已从 ${gameSourceLabel(syncableLink.source)} 更新游戏资料`);
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "外部数据同步失败，请稍后重试。";
      setMetadataSyncError(message);
      showToast(message);
    } finally {
      setSyncingMetadata(false);
    }
  }

  return (
    <section className="asset-detail-page game-detail-page">
      <div className="asset-hero card refined-detail-hero game-hero">
        <div className="refined-detail-toolbar game-hero-toolbar">
          <Link className="asset-back-link" href={backHref}>
            <Icon name="arrow-left" size="card" />返回游戏库
          </Link>
          <GameDetailActions game={game} onToast={showToast} />
        </div>
        <div className="asset-hero-main game-hero-main">
          <GameCover
            src={game.coverImage}
            title={game.title}
            size="detail"
            className="game-hero-cover"
            eager
          />
          <div className="asset-hero-copy game-hero-copy">
            <div className="refined-detail-kicker game-hero-kicker">
              <div className="asset-hero-badges">
                <span className={`pill green game-status-badge ${playStatusClass(game.playStatus)}`}>
                  {gamePlayStatusLabel[game.playStatus] ?? game.playStatus}
                </span>
                {summary.platforms.map((platform) => (
                  <GamePlatformBadge key={platform} platform={platform} />
                ))}
                {game.rating != null && <span className="pill">{game.rating.toFixed(1)} / 10</span>}
              </div>
              <span className="game-hero-id">{game.id.slice(-8).toUpperCase()}</span>
            </div>
            <h1>{game.title}</h1>
            {game.originalTitle && <p className="game-hero-original-title">{game.originalTitle}</p>}
            <p className="game-hero-description">{game.description?.trim() || "暂无简介"}</p>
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
          <p>仅当前持有的版本</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="refund-line" size="tag" /></span><div className="metric-label">累计回收</div></div>
          <div className="metric-value">{currency(summary.recovered)}</div>
          <p>卖出回收与追加内容退款合计</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="line-chart-line" size="tag" /></span><div className="metric-label">历史真实成本</div></div>
          <div className="metric-value">{currency(summary.realCost)}</div>
          <p>累计投入 − 累计回收，回收可能超过投入</p>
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
            <span className="eyebrow">持有记录</span>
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
                <GameAddOnList
                  gameId={game.id}
                  ownership={ownership}
                  onAdd={(parentAddOnId) => setAddOnTarget({ ownershipId: ownership.id, parentAddOnId })}
                  onRefund={(addOn) => setRefundTarget({ ownershipId: ownership.id, addOnId: addOn.id })}
                  onEdit={(addOn) => setAddOnTarget({ ownershipId: ownership.id, addOn })}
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
            <span className="eyebrow">资料来源</span>
            <h2>外部数据</h2>
            <p className="game-external-data-hint">同步会更新简介、封面、开发商、发行商、发售日期、类型和来源链接，不会覆盖评分、游玩状态、备注或持有消费。</p>
          </div>
          <div className="button-row">
            {supportsSwitchScrape && (
              <button className="btn btn-compact secondary" type="button" onClick={() => setNlibOpen(true)} title="按 16 位 Title ID 补全 Nintendo Switch 资料">
                <Icon name="gamepad" size="card" />
                Switch 刮削
              </button>
            )}
            <button className="btn btn-compact secondary" type="button" disabled={!syncableLink || syncingMetadata} onClick={syncMetadata} title={syncableLink ? `从 ${gameSourceLabel(syncableLink.source)} 同步` : "没有可同步的外部数据"}>
              <Icon name="refresh-line" size="card" />
              {syncingMetadata ? "同步中…" : "同步元数据"}
            </button>
          </div>
        </div>
        {metadataSyncError && <p className="form-error" role="alert">{metadataSyncError}</p>}
        {game.externalLinks.length === 0 ? (
          <div className="muted">
            {supportsSwitchScrape
              ? "暂无外部数据来源；可以点击上方「Switch 刮削」，按 Title ID 补全资料。"
              : "暂无外部数据来源；可以通过导入或编辑档案后再补充。"}
          </div>
        ) : (
          <div className="asset-info-grid game-external-link-grid">
            {game.externalLinks.map((link) => (
              <div className="asset-info-item" key={link.id}>
                <span>{gameSourceLabel(link.source)}</span>
                <strong className="game-external-link-value">
                  {trustedExternalUrl(link.url) ? (
                    <a href={trustedExternalUrl(link.url) ?? undefined} target="_blank" rel="noopener noreferrer"><Icon name="external-link-line" size="tag" />查看来源</a>
                  ) : (
                    <span className="muted">暂无可信来源链接</span>
                  )}
                </strong>
                {link.externalId && <small title={`完整外部 ID：${link.externalId}`}>外部 ID：{compactExternalId(link.externalId)}</small>}
                {link.lastSyncedAt && <small>最近同步：{dateText(link.lastSyncedAt)}</small>}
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
          game={game}
          ownershipId={addOnTarget.ownershipId}
          addOn={addOnTarget.addOn}
          initialParentId={addOnTarget.parentAddOnId}
          onClose={() => setAddOnTarget(null)}
          onToast={showToast}
        />
      )}
      {refundTarget && refundAddOn && <GameAddOnRefundDrawer gameId={game.id} ownershipId={refundTarget.ownershipId} addOn={refundAddOn} onClose={() => setRefundTarget(null)} onToast={showToast} />}
      {nlibOpen && (
        <GameNlibScrapeDrawer
          game={game}
          onClose={() => setNlibOpen(false)}
          onSaved={(message) => { showToast(message); router.refresh(); }}
        />
      )}
      {toast && <div className="game-library-toast" role="status">{toast}</div>}
    </section>
  );
}
