import Link from "next/link";
import { notFound } from "next/navigation";
import { AssetCover } from "@/components/asset-cover";
import { Icon } from "@/components/icon";
import { prisma } from "@/lib/prisma";
import { currency, dailyCost, dateText, statusLabel } from "@/lib/format";
import { AssetDetailActions } from "@/components/asset-detail-actions";

export default async function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const asset = await prisma.asset.findUnique({
    where: { id },
    include: {
      category: true,
      location: { include: { parent: true } },
      tags: { include: { tag: true } },
      maintenanceRecords: { orderBy: { date: "desc" } },
      addOns: { orderBy: { createdAt: "desc" } },
      attachments: { orderBy: { createdAt: "desc" } }
    }
  });
  if (!asset) notFound();

  const addOnCost = asset.addOns.filter((item) => item.included).reduce((sum, item) => sum + item.amount, 0);
  const maintenanceCost = asset.maintenanceRecords.reduce((sum, item) => sum + item.cost, 0);
  const totalCost = asset.price + addOnCost + maintenanceCost;
  const realCost = asset.status === "SOLD" ? asset.price - (asset.soldPrice ?? 0) + addOnCost + maintenanceCost : totalCost;

  return (
    <section>
      <div className="page-head">
        <div className="asset-detail-head">
          <AssetCover src={asset.coverImage} name={asset.name} categoryName={asset.category?.name} size="large" />
          <div>
            <Link className="btn secondary" href="/assets"><Icon name="arrow-left" size="card" />返回资产</Link>
            <div className="eyebrow" style={{ marginTop: 18 }}>{asset.assetCode}</div>
            <h1>{asset.name}</h1>
            <p>{asset.description ?? "没有描述"}</p>
          </div>
        </div>
        <AssetDetailActions assetId={asset.id} />
      </div>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card metric-card primary"><div className="metric-label">购买价格</div><div className="metric-value">{currency(asset.price)}</div></div>
        <div className="card metric-card"><div className="metric-label">总投入成本</div><div className="metric-value">{currency(totalCost)}</div></div>
        <div className="card metric-card"><div className="metric-label">真实成本</div><div className="metric-value">{currency(realCost)}</div></div>
        <div className="card metric-card"><div className="metric-label">日均成本</div><div className="metric-value">{currency(dailyCost(asset))}</div></div>
      </div>

      <div className="grid cols-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2>基础信息</h2>
          <div className="list">
            {[
              ["状态", statusLabel[asset.status]],
              ["分类", asset.category?.name ?? "-"],
              ["位置", asset.location ? `${asset.location.parent ? `${asset.location.parent.name} / ` : ""}${asset.location.name}` : "-"],
              ["购买日期", dateText(asset.purchaseDate)],
              ["购买渠道", asset.purchaseChannel ?? "-"],
              ["订单号", asset.orderNumber ?? "-"],
              ["序列号", asset.serialNumber ?? "-"],
              ["保修到期", dateText(asset.warrantyExpireDate)]
            ].map(([name, value]) => <div className="list-item" key={name}><span className="muted">{name}</span><strong>{value}</strong></div>)}
          </div>
          <div className="button-row" style={{ marginTop: 12 }}>{asset.tags.map((item) => <span className="pill green" key={item.tag.id}>{item.tag.name}</span>)}</div>
        </div>
        <div className="card">
          <h2>成本信息</h2>
          <div className="list">
            <div className="list-item"><span>原始购买价</span><strong>{currency(asset.price)}</strong></div>
            <div className="list-item"><span>附加项费用</span><strong>{currency(addOnCost)}</strong></div>
            <div className="list-item"><span>维护费用</span><strong>{currency(maintenanceCost)}</strong></div>
            <div className="list-item"><span>卖出价格</span><strong>{currency(asset.soldPrice)}</strong></div>
          </div>
        </div>
      </div>

      <div className="grid cols-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2>维护记录</h2>
          <div className="list">
            {asset.maintenanceRecords.map((item) => <div className="list-item" key={item.id}><span><strong>{item.type}</strong><span className="muted" style={{ display: "block" }}>{dateText(item.date)} · {item.description ?? ""}</span></span><span className="pill">{currency(item.cost)}</span></div>)}
            {asset.maintenanceRecords.length === 0 && <div className="empty">暂无维护记录</div>}
          </div>
        </div>
        <div className="card">
          <h2>附加项</h2>
          <div className="list">
            {asset.addOns.map((item) => <div className="list-item" key={item.id}><span><strong>{item.name}</strong><span className="muted" style={{ display: "block" }}>{dateText(item.purchaseDate)} · {item.description ?? ""}</span></span><span className="pill">{currency(item.amount)}</span></div>)}
            {asset.addOns.length === 0 && <div className="empty">暂无附加项</div>}
          </div>
        </div>
      </div>

      <div className="card">
        <h2><Icon name="attachment" size="card" /> 图片与附件</h2>
        <AssetDetailActions assetId={asset.id} uploadOnly />
        <div className="asset-grid" style={{ marginTop: 16 }}>
          {asset.attachments.map((item) => (
            <a className="card asset-card" href={item.filePath} target="_blank" key={item.id}>
              <div className="asset-cover">{item.fileType.startsWith("image/") ? <img src={item.filePath} alt={item.fileName} /> : <Icon name="file-3" size={34} />}</div>
              <strong>{item.fileName}</strong>
              <span className="muted">{Math.round(item.fileSize / 1024)} KB</span>
            </a>
          ))}
        </div>
      </div>

      {asset.notes && <div className="card" style={{ marginTop: 16 }}><h2>备注</h2><p>{asset.notes}</p></div>}
    </section>
  );
}
