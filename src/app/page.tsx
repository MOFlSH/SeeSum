import Link from "next/link";
import { AssetCover } from "@/components/asset-cover";
import { CategoryPie } from "@/components/charts";
import { DashboardInsightsPanel } from "@/components/dashboard-insights-panel";
import { TrendChartCard } from "@/components/trend-chart-card";
import { Icon } from "@/components/icon";
import { currency, statusLabel } from "@/lib/format";
import { getDashboard } from "@/lib/metrics";

// The dashboard depends on live local data and calendar-day deadlines.
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const data = await getDashboard();
  const m = data.metrics;
  const statusItems = [
    { label: "服役中", value: m.activeCount, className: "active" },
    { label: "已退役", value: m.retiredCount, className: "retired" },
    { label: "已卖出", value: m.soldCount, className: "sold" },
    { label: "丢失", value: m.lostCount, className: "lost" }
  ];
  const statusTotal = Math.max(1, m.assetCount ?? 0);
  const categoryPieData = data.categoryDistribution.map((item) => ({ name: item.name, value: item.value }));

  const amount = (value: number | null) => value === null ? "暂不可用" : currency(value);

  return (
    <div className="dashboard-layout has-insight-panel">
      <section>
        <div className="page-head">
          <div>
            <h1>资产总览</h1>
            <p>以实物资产为主，同时查看订阅支出、游戏投入与近期提醒。</p>
          </div>
          <Link className="btn btn-light" href="/assets?new=1"><Icon name="add" size="card" />新增资产</Link>
        </div>

        {data.errors.length > 0 && <div className="form-error-banner" role="status">{data.errors.join("；")}，请刷新重试。</div>}

        {/* 实物资产为主，订阅与游戏作为辅助摘要；不展示跨域总计。 */}
        <section className="dashboard-summary-grid">
          <div className="overview-hero-card dashboard-summary-main">
            <div className="overview-main">
              <div>
                <div className="metric-label">当前持有购入金额</div>
                <div className="overview-number">{amount(m.currentHeldPurchase)}</div>
                <div className="metric-note">仅原始购买价</div>
              </div>
              <div className="overview-secondary-grid">
                <div>
                  <span>当前持有总投入</span>
                  <strong>{amount(m.currentHeldTotal)}</strong>
                </div>
                <div>
                  <span>在用资产日均成本</span>
                  <strong>{amount(m.activeDailyCost)}</strong>
                </div>
                <div>
                  <span>当前持有件数</span>
                  <strong>{m.assetCount ?? "—"} 件</strong>
                </div>
              </div>
            </div>
            <div className="status-strip" aria-label="资产状态统计">
              {statusItems.map((item) => (
                <div className="status-stat" key={item.label}>
                  <div className="status-stat-head">
                    <span>{item.label}</span>
                    <strong>{item.value ?? "—"}</strong>
                  </div>
                  <div className="status-track">
                    <span
                      className={item.className}
                      style={{ width: (item.value ?? 0) > 0 ? `${Math.max(4, ((item.value ?? 0) / statusTotal) * 100)}%` : "0%" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card dashboard-summary-card">
            <div className="dashboard-summary-card-head">
              <span className="pill">订阅服务</span>
              <Link className="section-link" href="/subscriptions">查看全部<Icon name="arrow-right-s" size="tag" /></Link>
            </div>
            <div className="dashboard-summary-rows">
              <div className="dashboard-summary-row">
                <span>本月实际已支付</span>
                <strong>{amount(m.actualPaidThisMonth)}</strong>
              </div>
              <div className="dashboard-summary-row">
                <span>当前服务月均折算</span>
                <strong>{amount(m.monthSubscription)} <em>/ 月</em></strong>
              </div>
              <div className="dashboard-summary-row">
                <span>当前服务年化折算</span>
                <strong>{amount(m.annualSubscription)} <em>/ 年</em></strong>
              </div>
              <div className="dashboard-summary-row">
                <span>30 天内待续费</span>
                <strong>{m.renewalsSoonCount ?? "—"} <em>项</em></strong>
              </div>
            </div>
          </div>

          <div className="card dashboard-summary-card">
            <div className="dashboard-summary-card-head">
              <span className="pill">游戏库</span>
              <Link className="section-link" href="/games">查看全部<Icon name="arrow-right-s" size="tag" /></Link>
            </div>
            <div className="dashboard-summary-rows">
              <div className="dashboard-summary-row">
                <span>游戏库累计投入</span>
                <strong>{amount(m.gameTotalInvested)}</strong>
              </div>
              <div className="dashboard-summary-row">
                <span>当前收藏</span>
                <strong>{m.gameCurrentCollectionCount ?? "—"} <em>款</em></strong>
              </div>
              <div className="dashboard-summary-row">
                <span>当前持有投入</span>
                <strong>{amount(m.gameCurrentInvested)}</strong>
              </div>
              <div className="dashboard-summary-row">
                <span>本年游戏净支出</span>
                <strong>{amount(m.gameYearNetSpend)}</strong>
              </div>
            </div>
          </div>
        </section>

        <div className="grid cols-2" style={{ marginBottom: 16 }}>
          <TrendChartCard domainTrends={data.domainTrends} />
          <div className="card chart-card">
            <div className="chart-card-head">
              <div>
                <h2>当前持有实物资产分类</h2>
                <strong>{m.assetCount ?? "—"} 件资产</strong>
              </div>
            </div>
            <div className="chart-card-toolbar">
              <span className="chart-card-note">按总投入</span>
            </div>
            <CategoryPie data={categoryPieData} />
          </div>
        </div>

        <div className="grid cols-2">
          <div className="card asset-list-card">
            <div className="section-title-row">
              <h2>最近新增资产</h2>
              <Link className="section-link" href="/timeline">
                <Icon name="time" size="tag" />
                查看时间线
                <Icon name="arrow-right-s" size="tag" />
              </Link>
            </div>
            <div className="list">
              {data.recentAssets.length === 0 && (
                <div className="dashboard-empty-state">
                  <span><Icon name="box-3" size={22} /></span>
                  <div><strong>从第一件资产开始</strong><p>记录购买信息后，这里会自动形成时间线与成本趋势。</p></div>
                  <Link className="btn soft btn-compact" href="/assets?new=1">新增资产</Link>
                </div>
              )}
              {data.recentAssets.map((asset) => (
                <Link className="soft-asset-row" href={`/assets/${asset.id}`} key={asset.id}>
                  <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="thumb" />
                  <span>
                    <strong>{asset.name}</strong>
                    <span className="muted">{asset.category?.name ?? "未分类"}</span>
                  </span>
                  <span>
                    <span className="pill green">{statusLabel[asset.status]}</span>
                    <strong>{currency(asset.price)}</strong>
                  </span>
                </Link>
              ))}
            </div>
          </div>
          <div className="card asset-list-card">
            <div className="section-title-row">
              <h2>高价值资产</h2>
            </div>
            <div className="list">
              {data.highValueAssets.length === 0 && <div className="dashboard-list-empty">有资产记录后，这里会展示当前价值较高的项目。</div>}
              {data.highValueAssets.map((asset) => (
                <Link className="soft-asset-row" href={`/assets/${asset.id}`} key={asset.id}>
                  <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="thumb" />
                  <span>
                    <strong>{asset.name}</strong>
                    <span className="muted">{asset.category?.name ?? "未分类"}</span>
                  </span>
                  <span>
                    <span className="pill green">{statusLabel[asset.status]}</span>
                    <strong>{currency(asset.price)}</strong>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <DashboardInsightsPanel {...data.dashboardRecentItems} assets={data.reminderAssets} />
    </div>
  );
}