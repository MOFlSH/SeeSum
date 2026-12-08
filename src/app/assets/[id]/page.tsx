import Link from "next/link";
import { notFound } from "next/navigation";
import { AssetCover } from "@/components/asset-cover";
import { AssetDetailActions } from "@/components/asset-detail-actions";
import { AssetRecordControls, AddRecordButton } from "@/components/asset-record-drawer";
import { AttachmentDeleteButton } from "@/components/attachment-delete-button";
import { DailyCostAnalysisSection } from "@/components/daily-cost-analysis";
import { Icon } from "@/components/icon";
import { DetailMissingInfo } from "@/components/detail-missing-info";
import { assetCostBreakdown } from "@/lib/cost-utils";
import { analysisEndDate, targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import { inclusiveDays } from "@/lib/date";
import { locationFullPath } from "@/lib/locations";
import { prisma } from "@/lib/prisma";
import { currency, dateText, statusLabel } from "@/lib/format";
import { toPlain } from "@/lib/serialize";
import type { AddOn, Asset, Category, Location, MaintenanceRecord, Tag } from "@/lib/types";
import { SubscriptionService } from "@/lib/subscription-service";
import { SubscriptionDetailPage } from "@/components/subscription-detail-page";

const DAY = 86400000;

function locationText(asset: { location?: { name: string; parent?: { name: string } | null } | null }) {
  if (!asset.location) return "-";
  return asset.location.parent ? `${asset.location.parent.name} / ${asset.location.name}` : asset.location.name;
}

function daysUntil(value?: Date | string | null) {
  if (!value) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(value);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / DAY);
}

function remainingText(value?: Date | string | null) {
  const days = daysUntil(value);
  if (days === null) return "-";
  if (days > 0) return `剩余 ${days} 天`;
  if (days === 0) return "今天到期";
  return `已过期 ${Math.abs(days)} 天`;
}

function warrantyText(value?: Date | string | null) {
  const days = daysUntil(value);
  if (days === null) return "-";
  if (days > 0) return `剩余 ${days} 天`;
  if (days === 0) return "今天到期";
  return "已过保";
}

function safeDate(value?: Date | string | null) {
  return value ? dateText(value) : "-";
}

export default async function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [asset, meta] = await Promise.all([
    prisma.asset.findUnique({
      where: { id },
      include: {
        category: true,
        location: { include: { parent: true } },
        tags: { include: { tag: true } },
        maintenanceRecords: { orderBy: { date: "desc" } },
        addOns: { orderBy: { createdAt: "desc" } },
        attachments: { orderBy: { createdAt: "desc" } },
        reminders: true
      }
    }),
    Promise.all([
      prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
      prisma.tag.findMany({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
      prisma.location.findMany({ include: { parent: true }, orderBy: { name: "asc" } })
    ])
  ]);
  if (!asset) notFound();

  const [categories, tags, locations] = meta;
  const clientAsset = toPlain<Asset>(asset);
  const clientMeta = toPlain<{ categories: Category[]; tags: Tag[]; locations: Location[] }>({ categories, tags, locations });

  if (asset.isSubscription) {
    const subscription = await SubscriptionService.getById(id);
    if (!subscription) notFound();
    return (
      <SubscriptionDetailPage
        subscription={toPlain(subscription)}
        asset={clientAsset}
        meta={clientMeta}
      />
    );
  }

  const maintenanceClientRecords = toPlain<MaintenanceRecord[]>(asset.maintenanceRecords);
  const addonClientRecords = toPlain<AddOn[]>(asset.addOns);

  const isSubscription = asset.isSubscription;
  const costBreakdown = assetCostBreakdown({
    price: asset.price,
    status: asset.status,
    soldPrice: asset.soldPrice,
    addOns: asset.addOns,
    maintenanceRecords: asset.maintenanceRecords
  });
  const addOnTotalCost = costBreakdown.addOnsTotal;
  const addOnCost = costBreakdown.addOnsIncluded;
  const maintenanceTotalCost = costBreakdown.maintenanceTotal;
  const maintenanceCost = costBreakdown.maintenanceIncluded;
  const totalCost = costBreakdown.totalInvested;
  const realCost = costBreakdown.realCost;
  const dailyCostBasis = asset.status === "SOLD" ? realCost : totalCost;
  const heldDays = inclusiveDays(asset.purchaseDate, analysisEndDate(asset));
  const dailyAverage = dailyCostBasis / heldDays;
  const targetDailyCost = targetDailyCostFromGoal({
    targetType: asset.targetType,
    targetValue: asset.targetValue,
    targetUnit: asset.targetUnit,
    targetDailyCost: asset.targetDailyCost === null ? null : Number(asset.targetDailyCost),
    totalCost: dailyCostBasis
  });
  const warrantyValue = isSubscription ? remainingText(asset.nextRenewalDate) : warrantyText(asset.warrantyExpireDate);
  const warrantyLabel = isSubscription ? "续费剩余" : "保修剩余";
  const warrantyDate = isSubscription ? asset.nextRenewalDate : asset.warrantyExpireDate;
  const recentMaintenance = asset.maintenanceRecords.slice(0, 3);
  const recentAddOns = asset.addOns.slice(0, 3);
  const recentAttachments = asset.attachments.slice(0, 6);

  const assetLocationPath = locationFullPath(clientMeta.locations, asset.locationId) || locationText(asset);

  const infoItems = [
    ["当前状态", statusLabel[asset.status] ?? asset.status],
    ["分类", asset.category?.name ?? (isSubscription ? "软件服务" : "-")],
    ["位置", assetLocationPath],
    [isSubscription ? "购买 / 开始日期" : "购买日期", safeDate(asset.purchaseDate)],
    [isSubscription ? "服务商 / 渠道" : "购买渠道", asset.purchaseChannel ?? "-"],
    [isSubscription ? "付款方式 / 订单" : "订单号", asset.orderNumber ?? "-"],
    ["序列号", asset.serialNumber ?? "-"],
    [isSubscription ? "下次续费" : "保修到期", safeDate(warrantyDate)]
  ];
  const filledInfoItems = infoItems.filter(([, value]) => value !== "-");
  const missingInfoLabels = infoItems.filter(([, value]) => value === "-").map(([name]) => name);

  const costItems: Array<{ label: string; value: string; description: string }> = [
    {
      label: isSubscription ? "周期 / 买断价格" : "原始购买价",
      value: currency(costBreakdown.purchasePrice),
      description: "原始购入金额"
    },
    {
      label: "附加项（计入成本）",
      value: currency(costBreakdown.addOnsIncluded),
      description: "全部费用 " + currency(costBreakdown.addOnsTotal)
    },
    {
      label: "维护费用（计入成本）",
      value: currency(costBreakdown.maintenanceIncluded),
      description: "全部费用 " + currency(costBreakdown.maintenanceTotal)
    },
    ...(costBreakdown.recovery !== null
      ? [{
          label: "卖出回收",
          value: currency(costBreakdown.recovery),
          description: "记录的卖出金额"
        }]
      : []),
    {
      label: "总投入成本",
      value: currency(costBreakdown.totalInvested),
      description: "购买价 + 已计入附加项 + 已计入维护"
    },
    {
      label: "真实成本",
      value: currency(costBreakdown.realCost),
      description: costBreakdown.recovery === null
        ? "尚未卖出，等于总投入成本"
        : "总投入成本 − 卖出回收"
    }
  ];

  const basicInfo = (
    <section className="card asset-detail-section">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">资产档案</span>
          <h2>基础信息</h2>
        </div>
      </div>
      <div className="asset-info-grid">
        {filledInfoItems.map(([name, value]) => (
          <div className="asset-info-item" key={name}>
            <span>{name}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <DetailMissingInfo labels={missingInfoLabels} entityId={asset.id} />
      {asset.tags.length > 0 && (
        <div className="asset-tag-row">
          {asset.tags.map((item) => <Link className="pill green" href={`/assets?tagId=${item.tag.id}`} key={item.tag.id}>{item.tag.name}</Link>)}
        </div>
      )}
    </section>
  );

  const costSummary = (
    <section className="card asset-detail-section">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">投入与成本</span>
          <h2>成本摘要</h2>
        </div>
      </div>
      <div className="asset-info-grid compact">
        {costItems.map((item) => (
          <div className="asset-info-item" key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <small className="asset-cost-description">{item.description}</small>
          </div>
        ))}
      </div>
    </section>
  );

  const dailyCostAnalysis = (
    <DailyCostAnalysisSection
      assetId={asset.id}
      assetName={asset.name}
      asset={clientAsset}
      meta={clientMeta}
      lostDate={asset.lostDate}
      purchaseDate={asset.purchaseDate}
      retiredDate={asset.retiredDate}
      soldDate={asset.soldDate}
      status={asset.status}
      targetDailyCost={targetDailyCost}
      totalCost={dailyCostBasis}
    />
  );

  const maintenanceList = (
    <section className="card asset-detail-section">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">维护时间线</span>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <h2>维护记录</h2>
            <AddRecordButton assetId={asset.id} assetName={asset.name} mode="maintenance" />
          </div>
        </div>
        <div className="record-summary-row">
          <span className="pill">全部费用 {currency(maintenanceTotalCost)}</span>
          <span className="pill green">计入成本 {currency(maintenanceCost)}</span>
          <span className="pill gray">未计入成本 {currency(maintenanceTotalCost - maintenanceCost)}</span>
        </div>
      </div>
      <div className="asset-timeline" style={{ display: "block" }}>
        {asset.maintenanceRecords.map((item, index) => (
          <div className="addon-list-item" key={item.id}>
            <div className="addon-info-left">
              <strong className="addon-name">{item.type}</strong>
              <div className="addon-meta-text">
                {item.provider && <span>{item.provider}</span>}
                <span>{safeDate(item.date)}</span>
              </div>
              {item.description && <p className="addon-description">{item.description}</p>}
            </div>
            <div className="addon-cost-right">
              <div className="addon-amount">{currency(item.cost)}</div>
              <span className={`pill ${item.includeInCost ? "green" : "gray"}`}>
                {item.includeInCost ? "计入成本" : "不计入成本"}
              </span>
            </div>
            <div className="addon-actions">
              <AssetRecordControls assetId={asset.id} assetName={asset.name} mode="maintenance" record={maintenanceClientRecords[index]} />
            </div>
          </div>
        ))}
        {asset.maintenanceRecords.length === 0 && <div className="detail-compact-empty">暂无维护记录，可点击上方“添加维护记录”开始记录。</div>}
      </div>
    </section>
  );

  const addOnList = (
    <section className="card asset-detail-section">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">扩展投入</span>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <h2>附加项</h2>
            <AddRecordButton assetId={asset.id} assetName={asset.name} mode="addon" />
          </div>
        </div>
        <div className="record-summary-row">
          <span className="pill">全部费用 {currency(addOnTotalCost)}</span>
          <span className="pill green">计入成本 {currency(addOnCost)}</span>
          <span className="pill gray">未计入成本 {currency(addOnTotalCost - addOnCost)}</span>
        </div>
      </div>
      <div className="asset-timeline" style={{ display: "block" }}>
        {asset.addOns.map((item, index) => (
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
              <AssetRecordControls assetId={asset.id} assetName={asset.name} mode="addon" record={addonClientRecords[index]} />
            </div>
          </div>
        ))}
        {asset.addOns.length === 0 && <div className="detail-compact-empty">暂无附加项，可点击上方“添加附加项”开始记录。</div>}
      </div>
    </section>
  );

  const attachments = (
    <section className="card asset-detail-section">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">文件资料</span>
          <h2>附件</h2>
        </div>
        <AssetDetailActions assetId={asset.id} uploadOnly />
      </div>
      <div className="asset-attachment-grid">
        {asset.attachments.map((item) => (
          <article className="asset-attachment-card" key={item.id}>
            <a className="asset-attachment-preview" href={item.filePath} target="_blank">
              <div>{item.fileType.startsWith("image/") ? <img src={item.filePath} alt={item.fileName} /> : <Icon name="file-3" size={28} />}</div>
              <strong>{item.fileName}</strong>
              <span>{Math.round(item.fileSize / 1024)} KB</span>
            </a>
            <AttachmentDeleteButton assetId={asset.id} attachmentId={item.id} fileName={item.fileName} />
          </article>
        ))}
        {asset.attachments.length === 0 && <div className="detail-compact-empty">暂无附件，可点击上方“上传附件”添加凭证。</div>}
      </div>
    </section>
  );

  const notes = (
    <section className="card asset-detail-section">
      <div className="asset-section-head">
        <div>
          <span className="eyebrow">补充说明</span>
          <h2>备注</h2>
        </div>
      </div>
      <div className="asset-notes">
        {asset.notes ? asset.notes : <span className="muted">暂无备注。可在编辑资产中补充账号、授权码、使用规则或其他说明。</span>}
      </div>
    </section>
  );

  return (
    <section className="asset-detail-page">
      <div className="asset-hero card refined-detail-hero">
        <div className="refined-detail-toolbar">
          <Link className="asset-back-link" href="/assets"><Icon name="arrow-left" size="card" />返回资产</Link>
          <AssetDetailActions assetId={asset.id} asset={clientAsset} meta={clientMeta} />
        </div>
        <div className="asset-hero-main">
          <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="large" />
          <div className="asset-hero-copy">
            <div className="refined-detail-kicker">
              <div className="asset-hero-badges">
                <span className="pill green">{statusLabel[asset.status] ?? asset.status}</span>
                {asset.category ? (
                  <Link className="pill" href={`/assets?categoryId=${asset.category.id}`}>{asset.category.name}</Link>
                ) : (
                  <span className="pill">{isSubscription ? "软件服务" : "未分类"}</span>
                )}
              </div>
              <span className="refined-detail-id">{asset.assetCode}</span>
            </div>
            <h1>{asset.name}</h1>
            <p>{asset.description ?? (isSubscription ? "没有关于此软件服务的描述。" : "没有关于此资产的描述。")}</p>
            <div className="asset-hero-meta">
              <Link href={asset.locationId ? `/assets?locationId=${asset.locationId}` : "/assets"}><Icon name="map-pin" size="tag" />{assetLocationPath}</Link>
              <span><Icon name="calendar-line" size="tag" />{safeDate(asset.purchaseDate)}</span>
              <span><Icon name="shield-check" size="tag" />{warrantyValue}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="asset-metrics-grid refined-metrics-grid">
        <div className="card metric-card refined-metric-card featured">
          <div className="refined-metric-label"><span><Icon name="wallet-3" size="tag" /></span><div className="metric-label">总投入成本</div></div>
          <div className="metric-value">{currency(totalCost)}</div>
          <p>购买价 {currency(costBreakdown.purchasePrice)} · 计入附加项 {currency(addOnCost)} · 计入维护 {currency(maintenanceCost)}</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="funds" size="tag" /></span><div className="metric-label">日均成本</div></div>
          <div className="metric-value">{currency(dailyAverage)}</div>
          <p>{asset.status === "SOLD" ? "真实成本 ÷ " + heldDays + " 天" : "总投入成本 ÷ " + heldDays + " 天"}</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="calendar-check" size="tag" /></span><div className="metric-label">持有天数</div></div>
          <div className="metric-value">{heldDays}<span> 天</span></div>
          <p>{asset.status === "SOLD" && asset.soldDate ? `${safeDate(asset.purchaseDate)} - ${safeDate(asset.soldDate)}` : `自 ${safeDate(asset.purchaseDate)} 起`}</p>
        </div>
        <div className="card metric-card refined-metric-card">
          <div className="refined-metric-label"><span><Icon name="shield-check" size="tag" /></span><div className="metric-label">{warrantyLabel}</div></div>
          <div className="metric-value">{warrantyValue}</div>
          <p>{safeDate(warrantyDate)}</p>
        </div>
      </div>

      <div className="asset-detail-tabs refined-detail-tabs">
        <nav className="asset-detail-tab-list" aria-label="资产详情">
          <a className="asset-detail-tab" href="#overview"><Icon name="file-list-3" size="tag" />概览</a>
          <a className="asset-detail-tab" href="#cost"><Icon name="funds" size="tag" />成本</a>
          <a className="asset-detail-tab" href="#maintenance"><Icon name="tools" size="tag" />维护记录</a>
          <a className="asset-detail-tab" href="#addons"><Icon name="add-box" size="tag" />附加项</a>
          <a className="asset-detail-tab" href="#attachments"><Icon name="attachment-2" size="tag" />附件</a>
          <a className="asset-detail-tab" href="#notes"><Icon name="sticky-note" size="tag" />备注</a>
        </nav>
        <div className="asset-detail-tab-panel" id="overview">
          <div className="asset-overview-layout refined-overview-layout">
            <div className="asset-overview-main">
              {basicInfo}
              {costSummary}
              {dailyCostAnalysis}
            </div>
            <aside className="asset-overview-side">
              {recentMaintenance.length > 0 && (
                <section className="card asset-detail-section">
                  <div className="asset-section-head">
                    <div>
                      <span className="eyebrow">近期动态</span>
                      <h2>最近维护记录</h2>
                    </div>
                  </div>
                  <div className="asset-timeline compact">
                    {recentMaintenance.map((item) => (
                      <div className="asset-timeline-item" key={item.id}>
                        <div><strong>{item.type}</strong><span>{dateText(item.date)} · {item.provider ?? item.description ?? "无补充说明"}</span></div>
                        <em>{item.includeInCost ? currency(item.cost) : "未计入"}</em>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {recentAddOns.length > 0 && (
                <section className="card asset-detail-section">
                  <div className="asset-section-head">
                    <div>
                      <span className="eyebrow">近期动态</span>
                      <h2>最近附加项</h2>
                    </div>
                  </div>
                  <div className="asset-timeline compact">
                    {recentAddOns.map((item) => (
                      <div className="asset-timeline-item" key={item.id}>
                        <div><strong>{item.name}</strong><span>{safeDate(item.purchaseDate)} · {item.type ?? item.description ?? "附加项"}</span></div>
                        <em>{item.includeInCost ? currency(item.amount) : "未计入"}</em>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {recentAttachments.length > 0 && (
                <section className="card asset-detail-section">
                  <div className="asset-section-head">
                    <div>
                      <span className="eyebrow">文件预览</span>
                      <h2>最近附件</h2>
                    </div>
                  </div>
                  <div className="asset-attachment-grid preview">
                    {recentAttachments.map((item) => (
                      <a className="asset-attachment-card" href={item.filePath} target="_blank" key={item.id}>
                        <div>{item.fileType.startsWith("image/") ? <img src={item.filePath} alt={item.fileName} /> : <Icon name="file-3" size={24} />}</div>
                        <strong>{item.fileName}</strong>
                      </a>
                    ))}
                  </div>
                </section>
              )}
              {recentMaintenance.length === 0 && recentAddOns.length === 0 && recentAttachments.length === 0 && (
                <div className="card detail-compact-empty asset-overview-empty-summary">暂无近期资料，可从下方分区或顶部“添加记录”开始完善。</div>
              )}
            </aside>
          </div>
        </div>
        <div className="asset-detail-tab-panel" id="cost"><div className="asset-tab-stack">{costSummary}{dailyCostAnalysis}</div></div>
        <div className="asset-detail-tab-panel" id="maintenance">{maintenanceList}</div>
        <div className="asset-detail-tab-panel" id="addons">{addOnList}</div>
        <div className="asset-detail-tab-panel" id="attachments">{attachments}</div>
        <div className="asset-detail-tab-panel" id="notes">{notes}</div>
      </div>
    </section>
  );
}
