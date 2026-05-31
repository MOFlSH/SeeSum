"use client";

import { Icon } from "@/components/icon";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  subscription?: boolean;
  onClose: () => void;
  onSaved: () => void;
};

function isoDate(value?: string | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export function AssetForm({ asset, meta, subscription, onClose, onSaved }: Props) {
  async function submit(formData: FormData) {
    const payload = Object.fromEntries(formData.entries()) as Record<string, string>;
    const tagIds = formData.getAll("tagIds").map(String);
    const body = {
      ...payload,
      tagIds,
      isSubscription: subscription || payload.isSubscription === "on",
      autoRenew: payload.autoRenew === "on",
      price: Number(payload.price ?? 0),
      soldPrice: payload.soldPrice ? Number(payload.soldPrice) : null
    };
    await fetch(asset ? `/api/assets/${asset.id}` : "/api/assets", {
      method: asset ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    onSaved();
  }

  return (
    <div className="drawer">
      <div className="drawer-panel">
        <div className="page-head">
          <div>
            <div className="eyebrow">{asset ? "编辑资产" : "新增资产"}</div>
            <h1>{subscription ? "订阅服务" : "资产记录"}</h1>
          </div>
          <button className="btn secondary" onClick={onClose} type="button"><Icon name="close" size="card" />关闭</button>
        </div>
        <form action={submit} className="form-grid">
          <div className="field full">
            <label>名称</label>
            <input className="input" name="name" required defaultValue={asset?.name ?? ""} placeholder="例如 MacBook Pro 14" />
          </div>
          <div className="field full">
            <label>描述</label>
            <textarea className="textarea" name="description" defaultValue={asset?.description ?? ""} />
          </div>
          <div className="field">
            <label>分类</label>
            <select className="select" name="categoryId" defaultValue={asset?.category?.id ?? meta.categories.find((item) => subscription ? item.name === "软件服务" : item.enabled)?.id ?? ""}>
              <option value="">未分类</option>
              {meta.categories.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>状态</label>
            <select className="select" name="status" defaultValue={asset?.status ?? "ACTIVE"}>
              <option value="ACTIVE">服役中</option>
              <option value="RETIRED">已退役</option>
              <option value="SOLD">已卖出</option>
              <option value="LOST">丢失</option>
            </select>
          </div>
          <div className="field">
            <label>{subscription ? "周期价格" : "购买价格"}</label>
            <input className="input" name="price" type="number" step="0.01" defaultValue={asset?.price ?? 0} />
          </div>
          <div className="field">
            <label>购买 / 开始日期</label>
            <input className="input" name="purchaseDate" type="date" defaultValue={isoDate(asset?.purchaseDate)} />
          </div>
          <div className="field">
            <label>购买渠道</label>
            <input className="input" name="purchaseChannel" defaultValue={asset?.purchaseChannel ?? ""} />
          </div>
          <div className="field">
            <label>订单号</label>
            <input className="input" name="orderNumber" defaultValue={asset?.orderNumber ?? ""} />
          </div>
          <div className="field">
            <label>序列号</label>
            <input className="input" name="serialNumber" defaultValue={asset?.serialNumber ?? ""} />
          </div>
          <div className="field">
            <label>保修到期</label>
            <input className="input" name="warrantyExpireDate" type="date" defaultValue={isoDate(asset?.warrantyExpireDate)} />
          </div>
          <div className="field">
            <label>位置</label>
            <select className="select" name="locationId" defaultValue={asset?.location?.id ?? ""}>
              <option value="">未设置</option>
              {meta.locations.map((item) => <option value={item.id} key={item.id}>{item.parent ? `${item.parent.name} / ${item.name}` : item.name}</option>)}
            </select>
          </div>
          <input type="hidden" name="coverImage" defaultValue={asset?.coverImage ?? ""} />
          <div className="field">
            <label>封面</label>
            <div className="cover-upload-hint">保存资产后，可在详情页从本地上传或从 URL 抓取封面，并自动生成缩略图。</div>
          </div>
          <div className="field">
            <label>退役日期</label>
            <input className="input" name="retiredDate" type="date" defaultValue={isoDate(asset?.retiredDate)} />
          </div>
          <div className="field">
            <label>卖出日期</label>
            <input className="input" name="soldDate" type="date" defaultValue={isoDate(asset?.soldDate)} />
          </div>
          <div className="field">
            <label>卖出价格</label>
            <input className="input" name="soldPrice" type="number" step="0.01" defaultValue={asset?.soldPrice ?? ""} />
          </div>
          <div className="field">
            <label>丢失日期</label>
            <input className="input" name="lostDate" type="date" defaultValue={isoDate(asset?.lostDate)} />
          </div>
          <div className="field">
            <label>计费周期</label>
            <select className="select" name="billingCycle" defaultValue={asset?.billingCycle ?? (subscription ? "MONTHLY" : "")}>
              <option value="">非订阅</option>
              <option value="MONTHLY">每月</option>
              <option value="QUARTERLY">每季度</option>
              <option value="HALF_YEARLY">每半年</option>
              <option value="YEARLY">每年</option>
              <option value="ONE_TIME">一次性买断</option>
              <option value="CUSTOM">自定义周期</option>
            </select>
          </div>
          <div className="field">
            <label>下次续费日期</label>
            <input className="input" name="nextRenewalDate" type="date" defaultValue={isoDate(asset?.nextRenewalDate)} />
          </div>
          <div className="field full">
            <label>标签</label>
            <div className="button-row">
              {meta.tags.map((tag) => (
                <label className="pill" key={tag.id}>
                  <input type="checkbox" name="tagIds" value={tag.id} defaultChecked={asset?.tags.some((item) => item.tag.id === tag.id)} />
                  {tag.name}
                </label>
              ))}
            </div>
          </div>
          <div className="field full">
            <label>备注</label>
            <textarea className="textarea" name="notes" defaultValue={asset?.notes ?? ""} />
          </div>
          <div className="field full button-row">
            <label className="pill"><input name="isSubscription" type="checkbox" defaultChecked={asset?.isSubscription ?? subscription} /> 软件服务</label>
            <label className="pill"><input name="autoRenew" type="checkbox" defaultChecked={asset?.autoRenew ?? false} /> 自动续费</label>
          </div>
          <div className="full button-row">
            <button className="btn" type="submit">保存资产</button>
            <button className="btn secondary" onClick={onClose} type="button">取消</button>
          </div>
        </form>
      </div>
    </div>
  );
}
