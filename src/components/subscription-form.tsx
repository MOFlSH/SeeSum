"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { DatePicker, isoDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
};

export function SubscriptionForm({ asset, meta, onClose, onSaved }: Props) {
  const [billingCycle, setBillingCycle] = useState<string>(asset?.billingCycle ?? "MONTHLY");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(asset?.tags.map((item) => item.tag.id) ?? []);
  const [categoryId, setCategoryId] = useState<string>(asset?.category?.id ?? meta.categories.find((c) => c.name === "软件服务")?.id ?? "");
  const [status, setStatus] = useState<string>(asset?.status ?? "ACTIVE");
  
  // Calculate if a renewal reminder was already set
  const initialReminder = asset?.reminders?.find(r => r.type === "SUBSCRIPTION_RENEWAL");
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(!!initialReminder);
  
  // Calculate initial days before reminder
  const [reminderDays, setReminderDays] = useState<number>(3);

  useEffect(() => {
    setBillingCycle(asset?.billingCycle ?? "MONTHLY");
    setSelectedTagIds(asset?.tags.map((item) => item.tag.id) ?? []);
    setCategoryId(asset?.category?.id ?? meta.categories.find((c) => c.name === "软件服务")?.id ?? "");
    setStatus(asset?.status ?? "ACTIVE");
    const initialReminder = asset?.reminders?.find(r => r.type === "SUBSCRIPTION_RENEWAL");
    setReminderEnabled(!!initialReminder);
    if (initialReminder && asset?.nextRenewalDate) {
      const diffTime = new Date(asset.nextRenewalDate).getTime() - new Date(initialReminder.date).getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
      setReminderDays(diffDays > 0 ? diffDays : 3);
    } else {
      setReminderDays(3);
    }
  }, [asset?.id]);

  const isBuyout = billingCycle === "ONE_TIME";
  const tagGroups = meta.tags.reduce<Record<string, Tag[]>>((groups, tag) => {
    const group = tag.group || "未分组";
    groups[group] = [...(groups[group] ?? []), tag];
    return groups;
  }, {});

  function toggleTag(tagId: string) {
    setSelectedTagIds((ids) => ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId]);
  }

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

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(asset ? `/api/assets/${asset.id}` : "/api/assets", {
        method: asset ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "保存失败，请重试");
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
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
            <CustomSelect
              name="categoryId"
              value={categoryId}
              onChange={setCategoryId}
              disabled
              options={[
                { value: meta.categories.find(c => c.name === "软件服务")?.id ?? "", label: "软件服务" }
              ]}
              className="full-width"
            />
            <span className="field-hint">订阅与软件服务默认锁定在「软件服务」分类下</span>
          </div>
          <div className="field">
            <label>状态</label>
            <CustomSelect
              name="status"
              value={status}
              onChange={setStatus}
              options={[
                { value: "ACTIVE", label: "使用中 / 订阅中" },
                { value: "RETIRED", label: "已停用 / 已过期" }
              ]}
              className="full-width"
            />
          </div>
        </div>
      </div>

      {/* Group 2: Fee Info */}
      <div className="form-section" style={{ marginTop: 24 }}>
        <h3 className="section-title">费用与周期</h3>
        <div className="form-grid">
          <div className="field">
            <label>计费周期</label>
            <CustomSelect
              name="billingCycle"
              value={billingCycle}
              onChange={setBillingCycle}
              options={[
                { value: "MONTHLY", label: "每月" },
                { value: "QUARTERLY", label: "每季度" },
                { value: "HALF_YEARLY", label: "每半年" },
                { value: "YEARLY", label: "每年" },
                { value: "ONE_TIME", label: "一次性买断 (ONE_TIME)" },
                { value: "CUSTOM", label: "自定义周期" }
              ]}
              className="full-width"
            />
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
          <DatePicker label={isBuyout ? "购买日期" : "本期开始日期"} name="purchaseDate" defaultValue={isoDate(asset?.purchaseDate)} />
          {!isBuyout && (
            <DatePicker label="下次续费日期" name="nextRenewalDate" defaultValue={isoDate(asset?.nextRenewalDate)} />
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
                <CustomSelect
                  value={String(reminderDays)}
                  onChange={(val) => setReminderDays(Number(val))}
                  options={[
                    { value: "1", label: "提前 1 天" },
                    { value: "3", label: "提前 3 天" },
                    { value: "7", label: "提前 7 天" },
                    { value: "15", label: "提前 15 天" },
                    { value: "30", label: "提前 30 天" }
                  ]}
                  className="full-width"
                />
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
            {selectedTagIds.map((tagId) => <input type="hidden" name="tagIds" value={tagId} key={tagId} />)}
            <div className="asset-tag-picker">
              {Object.entries(tagGroups).map(([group, tags]) => (
                <div className="asset-tag-picker-group" key={group}>
                  <span>{group}</span>
                  <div>
                    {tags.map((tag) => {
                      const selected = selectedTagIds.includes(tag.id);
                      return (
                        <button
                          className={`asset-tag-choice ${selected ? "active" : ""}`}
                          style={{ "--tag-color": tag.color } as CSSProperties}
                          type="button"
                          onClick={() => toggleTag(tag.id)}
                          key={tag.id}
                        >
                          {selected && <Icon name="check" size={12} />}
                          {tag.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="field full">
            <label>备注</label>
            <textarea className="textarea" name="notes" defaultValue={asset?.notes ?? ""} placeholder="例如账号绑定邮箱、授权码等补充信息..." />
          </div>
        </div>
      </div>

      <div className="form-actions" style={{ marginTop: 28, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
        {error && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--danger)", fontSize: 13 }}>
            <Icon name="ri-error-warning-line" />
            <span>{error}</span>
          </div>
        )}
        <div style={{ display: "flex", gap: 12 }}>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon name="ri-loader-4-line" className="seesum-spinner" />
                保存中
              </span>
            ) : "保存软件服务"}
          </button>
          <button className="btn secondary" onClick={onClose} type="button" disabled={saving}>取消</button>
        </div>
      </div>
    </form>
  );
}
