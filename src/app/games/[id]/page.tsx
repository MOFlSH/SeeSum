import Link from "next/link";
import { notFound } from "next/navigation";
import { GameDetailActions } from "@/components/game-detail-actions";
import { GameAddOnControls, AddGameAddOnButton } from "@/components/game-addon-drawer";
import { Icon } from "@/components/icon";
import { GameService } from "@/lib/game-service";
import { calculateGameMetrics, formatPlaytime, isPhysicalMedia } from "@/lib/game-cost";
import { currency, dateText, gameMediaFormatLabel, gameStatusLabel } from "@/lib/format";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import { toPlain } from "@/lib/serialize";
import type { Game, GameAddOn } from "@/lib/types";

function safeDate(value?: Date | string | null) {
  return value ? dateText(value) : "-";
}

export default async function GameDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const game = await GameService.getById(id);
  if (!game) notFound();

  const clientGame = toPlain<Game>(game);
  const addOns = game.addOns ?? [];
  const clientAddOns = toPlain<GameAddOn[]>(addOns);

  const metrics = calculateGameMetrics(clientGame);
  const addOnTotal = addOns.reduce((sum, item) => sum + item.amount, 0);
  const addOnCost = addOns.filter((item) => item.includeInCost).reduce((sum, item) => sum + item.amount, 0);

  const infoItems: [string, string][] = [
    ["游戏状态", gameStatusLabel[game.status] ?? game.status],
    ["平台", game.platform],
    ["载体", gameMediaFormatLabel[game.mediaFormat] ?? game.mediaFormat],
    ["购买商店", game.store ?? "-"],
    ["区服", game.region ?? "-"],
    ["购买日期", safeDate(game.purchaseDate)],
    ["购买渠道", game.purchaseChannel ?? "-"],
    ["订单号", game.orderNumber ?? "-"],
    ["开发商", game.developer ?? "-"],
    ["发行商", game.publisher ?? "-"],
    ["发售日期", safeDate(game.releaseDate)],
    ["类型", game.genres ?? "-"]
  ];

  const playtimeItems: [string, string][] = [
    ["游玩时长", formatPlaytime(game.playtimeMinutes)],
    ["开始游玩", safeDate(game.startedAt)],
    ["通关日期", safeDate(game.finishedAt)],
    ["最近游玩", safeDate(game.lastPlayedAt)],
    ["用户评分", game.rating ? `${game.rating} / 5` : "-"],
    ["保留意愿", game.worthKeeping === "keep" ? "保留" : game.worthKeeping === "observe" ? "观察中" : game.worthKeeping === "archive" ? "归档" : "-"]
  ];

  const costItems: [string, string][] = [
    ["本体购买价", currency(game.price)],
    ["DLC / 追加内容", `${currency(addOnCost)} / ${currency(addOnTotal)}`],
    ["总投入", currency(metrics.totalInvested)],
    ["持有天数", `${metrics.heldDays} 天`],
    ["日均成本", currency(metrics.dailyCost)],
    ["每小时成本", metrics.hourlyCost !== null ? currency(metrics.hourlyCost) : "暂无游玩时长"]
  ];

  if (metrics.isPhysical && metrics.isSold) {
    costItems.push(["卖出价格", currency(game.soldPrice)]);
    costItems.push(["回血金额", currency(game.soldPrice)]);
    costItems.push(["真实成本", currency(metrics.realCost)]);
  }

  const externalLinks = game.externalLinks ?? [];

  return (
    <section className="game-detail-page">
      {/* Hero 区 */}
      <div className="game-hero card">
        <div className="game-hero-main">
          <div className="game-hero-cover">
            {proxiedCoverUrl(game.coverImage) ? (
              <img src={proxiedCoverUrl(game.coverImage) ?? undefined} alt={game.title} />
            ) : (
              <div className="game-hero-cover-fallback">
                <Icon name="gamepad" size={56} />
              </div>
            )}
          </div>
          <div className="game-hero-copy">
            <Link className="asset-back-link" href="/games">
              <Icon name="arrow-left" size="card" />返回游戏库
            </Link>
            <div className="asset-hero-badges">
              <span className="pill green">{gameStatusLabel[game.status] ?? game.status}</span>
              <span className="pill">{game.platform}</span>
              <span className="pill">{gameMediaFormatLabel[game.mediaFormat] ?? game.mediaFormat}</span>
              {game.region && <span className="pill">{game.region}</span>}
            </div>
            <div className="eyebrow game-hero-id">{game.id.slice(-8).toUpperCase()}</div>
            <h1>{game.title}</h1>
            {game.originalTitle && <p className="game-hero-original-title">{game.originalTitle}</p>}
            <p className="game-hero-description">{game.description ?? "没有关于此游戏的描述。"}</p>
            <div className="asset-hero-meta">
              <span><Icon name="calendar-line" size="tag" />{safeDate(game.purchaseDate)}</span>
              <span><Icon name="wallet" size="tag" />{currency(metrics.totalInvested)}</span>
              <span><Icon name="time" size="tag" />{formatPlaytime(game.playtimeMinutes)}</span>
            </div>
          </div>
        </div>
        <GameDetailActions game={clientGame} />
      </div>

      {/* 指标区 */}
      <div className="asset-metrics-grid">
        <div className="card metric-card primary asset-metric-featured">
          <div className="metric-label">总投入</div>
          <div className="metric-value">{currency(metrics.totalInvested)}</div>
          <p>含 DLC {currency(addOnCost)}</p>
        </div>
        <div className="card metric-card">
          <div className="metric-label">游玩时长</div>
          <div className="metric-value">{formatPlaytime(game.playtimeMinutes)}</div>
          <p>{metrics.playtimeHours > 0 ? `${metrics.playtimeHours.toFixed(1)} 小时` : "未记录游玩"}</p>
        </div>
        <div className="card metric-card">
          <div className="metric-label">每小时成本</div>
          <div className="metric-value">{metrics.hourlyCost !== null ? currency(metrics.hourlyCost) : "-"}</div>
          <p>{metrics.hourlyCost !== null ? "按总投入与游玩时长计算" : "暂无游玩时长"}</p>
        </div>
        <div className="card metric-card">
          <div className="metric-label">持有天数</div>
          <div className="metric-value">{metrics.heldDays}<span> 天</span></div>
          <p>{metrics.isSold && game.soldDate ? `${safeDate(game.purchaseDate)} - ${safeDate(game.soldDate)}` : `自 ${safeDate(game.purchaseDate)} 起`}</p>
        </div>
      </div>

      {/* Tab 区 */}
      <div className="asset-detail-tabs">
        <nav className="asset-detail-tab-list" aria-label="游戏详情">
          <a className="asset-detail-tab" href="#overview">概览</a>
          <a className="asset-detail-tab" href="#cost">成本分析</a>
          <a className="asset-detail-tab" href="#addons">DLC 与追加内容</a>
          <a className="asset-detail-tab" href="#notes">备注</a>
        </nav>

        {/* 概览 */}
        <div className="asset-detail-tab-panel" id="overview">
          <div className="asset-overview-layout">
            <div className="asset-overview-main">
              <section className="card asset-detail-section">
                <div className="asset-section-head">
                  <div>
                    <span className="eyebrow">Game Profile</span>
                    <h2>基础信息</h2>
                  </div>
                </div>
                <div className="asset-info-grid">
                  {infoItems.map(([name, value]) => (
                    <div className="asset-info-item" key={name}>
                      <span>{name}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
                {game.genres && (
                  <div className="asset-tag-row">
                    {game.genres.split(/[,，]/).map((g) => g.trim()).filter(Boolean).map((genre) => (
                      <span className="pill green" key={genre}>{genre}</span>
                    ))}
                  </div>
                )}
              </section>

              <section className="card asset-detail-section">
                <div className="asset-section-head">
                  <div>
                    <span className="eyebrow">Playtime</span>
                    <h2>游玩记录</h2>
                  </div>
                </div>
                <div className="asset-info-grid">
                  {playtimeItems.map(([name, value]) => (
                    <div className="asset-info-item" key={name}>
                      <span>{name}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
              </section>

              {externalLinks.length > 0 && (
                <section className="card asset-detail-section">
                  <div className="asset-section-head">
                    <div>
                      <span className="eyebrow">External Links</span>
                      <h2>外部链接</h2>
                    </div>
                  </div>
                  <div className="asset-info-grid">
                    {externalLinks.map((link) => (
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
                </section>
              )}
            </div>

            <aside className="asset-overview-side">
              <section className="card asset-detail-section">
                <div className="asset-section-head">
                  <div>
                    <span className="eyebrow">Cost Summary</span>
                    <h2>成本摘要</h2>
                  </div>
                </div>
                <div className="asset-info-grid compact">
                  {costItems.map(([name, value]) => (
                    <div className="asset-info-item" key={name}>
                      <span>{name}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
              </section>
            </aside>
          </div>
        </div>

        {/* 成本分析 */}
        <div className="asset-detail-tab-panel" id="cost">
          <div className="asset-tab-stack">
            <section className="card asset-detail-section">
              <div className="asset-section-head">
                <div>
                  <span className="eyebrow">Cost Analysis</span>
                  <h2>成本分析</h2>
                </div>
              </div>
              <div className="asset-info-grid compact">
                {costItems.map(([name, value]) => (
                  <div className="asset-info-item" key={name}>
                    <span>{name}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              {metrics.isPhysical && (
                <div className="record-summary-row" style={{ marginTop: 12 }}>
                  <span className="pill">实体载体 {gameMediaFormatLabel[game.mediaFormat]}</span>
                  {metrics.isSold ? (
                    <>
                      <span className="pill green">已卖出 {currency(game.soldPrice)}</span>
                      <span className="pill">真实成本 {currency(metrics.realCost)}</span>
                    </>
                  ) : (
                    <span className="pill gray">未卖出，可记录卖出回血</span>
                  )}
                </div>
              )}
              {!metrics.isPhysical && (
                <div className="record-summary-row" style={{ marginTop: 12 }}>
                  <span className="pill gray">数字版 / 订阅库 / 礼物 / 借用 不支持卖出回血</span>
                </div>
              )}
            </section>
          </div>
        </div>

        {/* DLC 与追加内容 */}
        <div className="asset-detail-tab-panel" id="addons">
          <section className="card asset-detail-section">
            <div className="asset-section-head">
              <div>
                <span className="eyebrow">Add-ons</span>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <h2>DLC 与追加内容</h2>
                  <AddGameAddOnButton gameId={game.id} gameTitle={game.title} />
                </div>
              </div>
              <div className="record-summary-row">
                <span className="pill">全部 {currency(addOnTotal)}</span>
                <span className="pill green">已计入 {currency(addOnCost)}</span>
                <span className="pill gray">未计入 {currency(addOnTotal - addOnCost)}</span>
              </div>
            </div>
            <div className="asset-timeline" style={{ display: "block" }}>
              {addOns.map((item, index) => (
                <div className="addon-list-item" key={item.id}>
                  <div className="addon-info-left">
                    <strong className="addon-name">{item.name}</strong>
                    <div className="addon-meta-text">
                      {item.type && <span>{item.type}</span>}
                      {item.purchaseChannel && <span>{item.purchaseChannel}</span>}
                      <span>{safeDate(item.purchaseDate)}</span>
                    </div>
                    {item.description && <p className="addon-description">{item.description}</p>}
                  </div>
                  <div className="addon-cost-right">
                    <div className="addon-amount">{currency(item.amount)}</div>
                    <span className={`pill ${item.includeInCost ? "green" : "gray"}`}>
                      {item.includeInCost ? "计入成本" : "不计入成本"}
                    </span>
                  </div>
                  <div className="addon-actions">
                    <GameAddOnControls gameId={game.id} gameTitle={game.title} addOn={clientAddOns[index]} />
                  </div>
                </div>
              ))}
              {addOns.length === 0 && <div className="empty">暂无 DLC 或追加内容</div>}
            </div>
          </section>
        </div>

        {/* 备注 */}
        <div className="asset-detail-tab-panel" id="notes">
          <section className="card asset-detail-section">
            <div className="asset-section-head">
              <div>
                <span className="eyebrow">Notes</span>
                <h2>备注</h2>
              </div>
            </div>
            <div className="asset-notes">
              {game.notes ? game.notes : <span className="muted">暂无备注。可在编辑游戏中补充存档、版本、账号绑定或其他说明。</span>}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
