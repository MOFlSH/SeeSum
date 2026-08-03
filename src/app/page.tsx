import Link from "next/link";
import { AssetCover } from "@/components/asset-cover";
import { CategoryPie } from "@/components/charts";
import { DashboardInsightsPanel } from "@/components/dashboard-insights-panel";
import { TrendChartCard } from "@/components/trend-chart-card";
import { Icon } from "@/components/icon";
import { currency, statusLabel } from "@/lib/format";
import { getDashboard } from "@/lib/metrics";

export default async function DashboardPage() {
  const data = await getDashboard();
  const statusItems = [
    { label: "服役中", value: data.metrics.activeCount, className: "active" },
    { label: "已退役", value: data.metrics.retiredCount, className: "retired" },
    { label: "已卖出", value: data.metrics.soldCount, className: "sold" },
    { label: "丢失", value: data.metrics.lostCount, className: "lost" }
  ];
  const statusTotal = Math.max(1, data.metrics.assetCount);

  return (
    <div className="dashboard-layout">
      <section>
        <div className="page-head">
          <div>
            <h1>资产总览</h1>
            <p>看清当前持有、日均成本与近期提醒。</p>
          </div>
          <Link className="btn btn-light" href="/assets"><Icon name="add" size="card" />新增资产</Link>
        </div>

        <section className="overview-hero-card">
          <div className="overview-main">
            <div>
              <div className="metric-label">当前持有资产总额</div>
              <div className="overview-number">{currency(data.metrics.currentHolding)}</div>
            </div>
            <div className="overview-secondary-grid">
              <div>
                <span>当前日均成本</span>
                <strong>{currency(data.metrics.activeDailyCost)}</strong>
              </div>
              <div>
                <span>累计购入金额</span>
                <strong>{currency(data.metrics.cumulativePurchase)}</strong>
              </div>
              <div>
                <span>资产数量</span>
                <strong>{data.metrics.assetCount} 件</strong>
              </div>
            </div>
          </div>
          <div className="status-strip" aria-label="资产状态统计">
            {statusItems.map((item) => (
              <div className="status-stat" key={item.label}>
                <div className="status-stat-head">
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
                <div className="status-track">
                  <span className={item.className} style={{ width: `${Math.max(4, (item.value / statusTotal) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="grid cols-2" style={{ marginBottom: 16 }}>
          <TrendChartCard
            thisYearTrend={data.thisYearTrend}
            allTrend={data.allTrend}
            currentHolding={data.metrics.currentHolding}
          />
          <div className="card chart-card">
            <div className="chart-card-head">
              <div>
                <h2>资产类型分布</h2>
                <strong>{data.metrics.assetCount} 件资产</strong>
              </div>
              <div className="range-pills"><span className="pill green">当前</span></div>
            </div>
            <CategoryPie data={data.categoryDistribution} />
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
            <h2>高价值资产</h2>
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

      <aside className="insight-panel">
        <h2>今日洞悉</h2>
        <div className="insight-section">
          <div className="insight-title"><Icon name="money-cny-circle" size="card" />订阅支出</div>
          <div className="subscription-summary">
            <div><span>年度</span><strong>{currency(data.metrics.annualSubscription)} / 年</strong></div>
            <div><span>本月</span><strong>{currency(data.metrics.monthSubscription)} / 月</strong></div>
          </div>
        </div>
        <DashboardInsightsPanel items={data.dashboardInsightItems} />
      </aside>
    </div>
  );
}
