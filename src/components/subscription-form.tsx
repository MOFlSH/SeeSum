"use client";

import { useState } from "react";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
};

function isoDate(value?: string | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export function SubscriptionForm({ asset, meta, onClose, onSaved }: Props) {
  const [billingCycle, setBillingCycle] = useState<string>(asset?.billingCycle ?? "MONTHLY");
  
  // Calculate if a renewal reminder was already set
  const initialReminder = asset?.reminders?.find(r => r.type === "SUBSCRIPTION_RENEWAL");
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(!!initialReminder);
  
  // Calculate initial days before reminder
  const [reminderDays, setReminderDays] = useState<number>(() => {
    if (initialReminder && asset?.nextRenewalDate) {
      const diffTime = new Date(asset.nextRenewalDate).getTime() - new Date(initialReminder.date).getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
      return diffDays > 0 ? diffDays : 3;
    }
    return 3; // Default to 3 days
  });

  const isBuyout = billingCycle === "ONE_TIME";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries()) as Record<string, any>;
    const tagIds = formData.getAll("tagIds").map(String);
    
    // Auto find "软件服务" category ID
    const softwareCategory = meta.categories.find(c => c.name === "软件服务");
    const categoryId = softwareCategory?.id ?? payload.categoryId ?? null;

    const body: any = {
      name: payload.name,
      description: payload.description || null,
      categoryId: categoryId,
      status: payload.status ?? "ACTIVE",
      price: Number(payload.price ?? 0),
      purchaseDate: payload.purchaseDate || null,
      purchaseChannel: payload.purchaseChannel || null, // Service Provider
      orderNumber: payload.orderNumber || null, // Payment Method
      notes: payload.notes || null,
      isSubscription: true,
      billingCycle: billingCycle,
      tagIds,
      autoRenew: !isBuyout && payload.autoRenew === "on"
    };

    if (!isBuyout) {
      body.nextRenewalDate = payload.nextRenewalDate || null;
      // Handle reminder date calculation
      if (reminderEnabled && payload.nextRenewalDate) {
        const nextRenewal = new Date(payload.nextRenewalDate);
        const reminderDate = new Date(nextRenewal);
        reminderDate.setDate(reminderDate.getDate() - Number(reminderDays));
        body.renewalReminderDate = reminderDate.toISOString();
        body.reminderDaysBefore = Number(reminderDays);
      } else {
        body.renewalReminderDate = null;
      }
    } else {
      body.nextRenewalDate = null;
      body.renewalReminderDate = null;
      body.autoRenew = false;
    }

    await fetch(asset ? `/api/assets/${asset.id}` : "/api/assets", {
      method: asset ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    
    onSaved();
  }

  return (
    <form onSubmit={handleSubmit} className="subscription-drawer-form">
      {/* Group 1: Basic Info */}
      <div className="form-section">
        <h3 className="section-title">基础信息</h3>
        <div className="form-grid">
          <div className="field full">
            <label>服务名称</label>
            <input className="input" name="name" required defaultValue={asset?.name ?? ""} placeholder="例如 ChatGPT Plus, Adobe Creative Cloud" />
          </div>
          <div className="field full">
            <label>描述</label>
            <textarea className="textarea" name="description" defaultValue={asset?.description ?? ""} placeholder="记录账号、用途或其他简短说明" />
          </div>
          <div className="field">
            <label>服务分类</label>
            <select className="select" name="categoryId" disabled defaultValue={meta.categories.find(c => c.name === "软件服务")?.id ?? ""}>
              <option value="">软件服务</option>
              {meta.categories.map((c) => (
                <option value={c.id} key={c.id}>{c.name}</option>
              ))}
            </select>
            <span className="field-hint">订阅与软件服务默认锁定在「软件服务」分类下</span>
          </div>
          <div className="field">
            <label>状态</label>
            <select className="select" name="status" defaultValue={asset?.status ?? "ACTIVE"}>
              <option value="ACTIVE">使用中 / 订阅中</option>
              <option value="RETIRED">已停用 / 已过期</option>
            </select>
          </div>
        </div>
      </div>

      {/* Group 2: Fee Info */}
      <div className="form-section" style={{ marginTop: 24 }}>
        <h3 className="section-title">费用与周期</h3>
        <div className="form-grid">
          <div className="field">
            <label>计费周期</label>
            <select 
              className="select" 
              name="billingCycle" 
              value={billingCycle} 
              onChange={(e) => setBillingCycle(e.target.value)}
            >
              <option value="MONTHLY">每月</option>
              <option value="QUARTERLY">每季度</option>
              <option value="HALF_YEARLY">每半年</option>
              <option value="YEARLY">每年</option>
              <option value="ONE_TIME">一次性买断 (ONE_TIME)</option>
              <option value="CUSTOM">自定义周期</option>
            </select>
          </div>
          <div className="field">
            <label>{isBuyout ? "买断价格" : "订阅价格"} (CNY)</label>
            <input className="input" name="price" type="number" step="0.01" defaultValue={asset?.price ?? 0} />
          </div>
          <div className="field">
            <label>服务商 / 购买渠道</label>
            <input className="input" name="purchaseChannel" defaultValue={asset?.purchaseChannel ?? ""} placeholder="例如 Apple App Store, 官方网站" />
          </div>
          <div className="field">
            <label>付款方式</label>
            <input className="input" name="orderNumber" defaultValue={asset?.orderNumber ?? ""} placeholder="例如 微信支付、支付宝、信用卡" />
          </div>
          <div className="field">
            <label>{isBuyout ? "购买日期" : "本期开始日期"}</label>
            <input className="input" name="purchaseDate" type="date" defaultValue={isoDate(asset?.purchaseDate)} />
          </div>
          {!isBuyout && (
            <div className="field">
              <label>下次续费日期</label>
              <input className="input" name="nextRenewalDate" type="date" defaultValue={isoDate(asset?.nextRenewalDate)} />
            </div>
          )}
          {!isBuyout && (
            <div className="field full button-row" style={{ marginTop: 4 }}>
              <label className="pill" style={{ cursor: "pointer" }}>
                <input name="autoRenew" type="checkbox" defaultChecked={asset?.autoRenew ?? false} /> 自动续费
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Group 3: Reminders & Notes */}
      {!isBuyout && (
        <div className="form-section" style={{ marginTop: 24 }}>
          <h3 className="section-title">续费提醒</h3>
          <div className="form-grid">
            <div className="field full button-row">
              <label className="pill" style={{ cursor: "pointer" }}>
                <input 
                  type="checkbox" 
                  checked={reminderEnabled} 
                  onChange={(e) => setReminderEnabled(e.target.checked)} 
                /> 开启续费提醒
              </label>
            </div>
            {reminderEnabled && (
              <div className="field full">
                <label>提前几天提醒</label>
                <select 
                  className="select" 
                  value={reminderDays} 
                  onChange={(e) => setReminderDays(Number(e.target.value))}
                >
                  <option value="1">提前 1 天</option>
                  <option value="3">提前 3 天</option>
                  <option value="7">提前 7 天</option>
                  <option value="15">提前 15 天</option>
                  <option value="30">提前 30 天</option>
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Group 4: Tags & Notes */}
      <div className="form-section" style={{ marginTop: 24 }}>
        <h3 className="section-title">标签与备注</h3>
        <div className="form-grid">
          <div className="field full">
            <label>选择标签</label>
            <div className="button-row">
              {meta.tags.map((tag) => (
                <label className="pill" key={tag.id} style={{ cursor: "pointer" }}>
                  <input type="checkbox" name="tagIds" value={tag.id} defaultChecked={asset?.tags.some((item) => item.tag.id === tag.id)} />
                  {tag.name}
                </label>
              ))}
            </div>
          </div>
          <div className="field full">
            <label>备注</label>
            <textarea className="textarea" name="notes" defaultValue={asset?.notes ?? ""} placeholder="例如账号绑定邮箱、授权码等补充信息..." />
          </div>
        </div>
      </div>

      <div className="form-actions" style={{ marginTop: 28, display: "flex", gap: 12 }}>
        <button className="btn" type="submit">保存软件服务</button>
        <button className="btn secondary" onClick={onClose} type="button">取消</button>
      </div>
    </form>
  );
}
