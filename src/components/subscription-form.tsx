"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import type { Asset, Category, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[] };
  onClose: () => void;
  onSaved: () => void;
};

export function SubscriptionForm({ asset, meta, onClose, onSaved }: Props) {
  const [billingCycle, setBillingCycle] = useState<string>(asset?.billingCycle ?? "MONTHLY");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(asset?.tags.map((item) => item.tag.id) ?? []);
  const [categoryId, setCategoryId] = useState<string>(asset?.category?.id ?? meta.categories.find((c) => c.name === "软件服务")?.id ?? "");
  const [status, setStatus] = useState<string>(asset?.subStatus ?? (asset?.status === "RETIRED" ? "expired" : "active"));
  
  // Custom subscription states
  const [price, setPrice] = useState<number>(asset?.price ?? 0);
  const [startDate, setStartDate] = useState<string>(isoDate(asset?.purchaseDate) || (!asset ? todayDate() : ""));
  const [createFirstBill, setCreateFirstBill] = useState<boolean>(true);

  // Collapsible Value Evaluation states
  const [usageFrequency, setUsageFrequency] = useState<string>(asset?.usageFrequency ?? "");
  const [worthKeeping, setWorthKeeping] = useState<string>(asset?.worthKeeping ?? "");
  const [valueRating, setValueRating] = useState<number>(asset?.valueRating ?? 0);
  const [notes, setNotes] = useState<string>(asset?.notes ?? "");
  const [showEvaluation, setShowEvaluation] = useState<boolean>(
    !!(asset?.usageFrequency || asset?.worthKeeping || asset?.valueRating)
  );

  // Calculate if a renewal reminder was already set
  const initialReminder = asset?.reminders?.find(r => r.type === "SUBSCRIPTION_RENEWAL");
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(!!initialReminder);
  
  // Calculate initial days before reminder
  const [reminderDays, setReminderDays] = useState<number>(3);

  useEffect(() => {
    setBillingCycle(asset?.billingCycle ?? "MONTHLY");
    setSelectedTagIds(asset?.tags.map((item) => item.tag.id) ?? []);
    setCategoryId(asset?.category?.id ?? meta.categories.find((c) => c.name === "软件服务")?.id ?? "");
    setStatus(asset?.subStatus ?? (asset?.status === "RETIRED" ? "expired" : "active"));
    setPrice(asset?.price ?? 0);
    setStartDate(isoDate(asset?.purchaseDate) || (!asset ? todayDate() : ""));
    
    // Value evaluation states
    setUsageFrequency(asset?.usageFrequency ?? "");
    setWorthKeeping(asset?.worthKeeping ?? "");
    setValueRating(asset?.valueRating ?? 0);
    setNotes(asset?.notes ?? "");
    setShowEvaluation(!!(asset?.usageFrequency || asset?.worthKeeping || asset?.valueRating));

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
      status: payload.status || "active",
      price: Number(payload.price ?? 0),
      purchaseDate: payload.purchaseDate || null,
      startDate: payload.purchaseDate || null,
      purchaseChannel: payload.provider || null,
      provider: payload.provider || null,
      orderNumber: payload.paymentMethod || null,
      paymentMethod: payload.paymentMethod || null,
      serviceUrl: payload.serviceUrl || null,
      manageUrl: payload.manageUrl || null,
      notes: notes || null,
      isSubscription: true,
      billingCycle: billingCycle,
      tagIds,
      autoRenew: !isBuyout && payload.autoRenew === "on",
      usageFrequency: usageFrequency || null,
      valueRating: valueRating > 0 ? Number(valueRating) : null,
      worthKeeping: worthKeeping || null,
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
      const res = await fetch(asset ? `/api/subscriptions/${asset.id}` : "/api/assets", {
        method: asset ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "保存失败，请重试");
      }
      
      const savedAsset = await res.json();
      
      // Auto-create first bill if selected
      if (!asset && createFirstBill && body.price > 0 && body.purchaseDate && body.purchaseDate <= todayDate()) {
        const billRes = await fetch(`/api/subscriptions/${savedAsset.id}/bills`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            billDate: new Date(`${body.purchaseDate}T00:00:00`).toISOString(),
            amount: body.price,
            currency: "CNY",
            status: "paid",
            paymentMethod: body.paymentMethod || null,
            note: "首笔账单 (系统自动记录)"
          })
        });
        if (!billRes.ok) {
          console.error("Failed to create first bill automatically");
        }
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
      {/* Sticky Header inside form */}
      <div className="drawer-header-sticky">
        <div>
          <div className="eyebrow">{asset ? "修改软件服务" : "新增软件服务"}</div>
          <h1>订阅与买断服务</h1>
        </div>
        <div className="drawer-header-actions" style={{ display: "flex", gap: "12px" }}>
          <button className="btn secondary" onClick={onClose} type="button" disabled={saving}>
            取消
          </button>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon name="ri-loader-4-line" className="seesum-spinner" />
                保存中
              </span>
            ) : "保存"}
          </button>
        </div>
      </div>

      {error && (
        <div className="form-error-banner">
          <Icon name="error-warning" />
          <span>{error}</span>
        </div>
      )}
      {/* Group 1: Basic Info */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="file-list-3" size="card" />
          基础信息
        </h3>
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
            <label>订阅状态</label>
            <CustomSelect
              name="status"
              value={status}
              onChange={(val) => {
                setStatus(val);
                if (val === "lifetime") {
                  setBillingCycle("ONE_TIME");
                }
              }}
              options={[
                { value: "trialing", label: "试用中" },
                { value: "active", label: "订阅中 / 使用中" },
                { value: "paused", label: "已暂停" },
                { value: "cancelled", label: "已取消" },
                { value: "expired", label: "已过期" },
                { value: "lifetime", label: "永久权益 / 一次性买断" }
              ]}
              className="full-width"
            />
          </div>
        </div>
      </div>

      {/* Group 2: Fee Info */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="wallet" size="card" />
          费用与周期
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>计费周期</label>
            <CustomSelect
              name="billingCycle"
              value={billingCycle}
              onChange={(val) => {
                setBillingCycle(val);
                if (val === "ONE_TIME" && status !== "lifetime") {
                  setStatus("lifetime");
                } else if (val !== "ONE_TIME" && status === "lifetime") {
                  setStatus("active");
                }
              }}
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
            <input
              className="input"
              name="price"
              type="number"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label>提供商 / 平台</label>
            <input className="input" name="provider" defaultValue={asset?.purchaseChannel ?? ""} placeholder="例如 Apple App Store, 官方网站" />
          </div>
          <div className="field">
            <label>付款方式</label>
            <input className="input" name="paymentMethod" defaultValue={asset?.paymentMethod ?? asset?.orderNumber ?? ""} placeholder="例如 微信支付、支付宝、信用卡" />
          </div>
          <DatePicker
            label={isBuyout ? "购买日期" : "本期开始日期"}
            name="purchaseDate"
            defaultValue={startDate}
            onChange={setStartDate}
          />
          {!isBuyout && (
            <DatePicker label="下次续费日期" name="nextRenewalDate" defaultValue={isoDate(asset?.nextRenewalDate)} />
          )}
          {!isBuyout && (
            <div className="field full" style={{ marginTop: 4 }}>
              <label className="seesum-switch-label">
                <input name="autoRenew" type="checkbox" defaultChecked={asset?.autoRenew ?? false} />
                <span>自动续费</span>
              </label>
            </div>
          )}

          {/* First bill creation checkbox */}
          {!asset && price > 0 && startDate && startDate <= todayDate() && (
            <div className="field full" style={{ marginTop: 4 }}>
              <div className="first-bill-highlight">
                <label className="seesum-switch-label" style={{ color: "var(--forest)" }}>
                  <input
                    type="checkbox"
                    checked={createFirstBill}
                    onChange={(e) => setCreateFirstBill(e.target.checked)}
                  />
                  <span>将起始日期作为首笔扣费记录 (¥{price})</span>
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Group 3: Links */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="links" size="card" />
          快捷链接
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>官网 / 服务地址</label>
            <input className="input" name="serviceUrl" type="url" defaultValue={asset?.serviceUrl ?? ""} placeholder="https://..." />
          </div>
          <div className="field">
            <label>账号管理地址</label>
            <input className="input" name="manageUrl" type="url" defaultValue={asset?.manageUrl ?? ""} placeholder="https://..." />
          </div>
        </div>
      </div>

      {/* Group 4: Reminders */}
      {!isBuyout && (
        <div className="form-section">
          <h3 className="section-title">
            <Icon name="notification-3" size="card" />
            续费提醒
          </h3>
          <div className="form-grid">
            <div className="field full">
              <label className="seesum-switch-label">
                <input 
                  type="checkbox" 
                  checked={reminderEnabled} 
                  onChange={(e) => setReminderEnabled(e.target.checked)} 
                />
                <span>开启续费提醒</span>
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

      {/* Group 5: Tags */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="bookmark" size="card" />
          分类标签
        </h3>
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
        </div>
      </div>

      {/* Group 6: Collapsible Value Evaluation */}
      <div className="form-section collapsible-section">
        <button
          type="button"
          className="section-collapse-header"
          onClick={() => setShowEvaluation(!showEvaluation)}
        >
          <span className="section-title-text">
            <Icon name="heart-pulse" size="card" />
            使用价值评估 (选填)
          </span>
          <Icon name={showEvaluation ? "arrow-down-s" : "arrow-right-s"} size="card" />
        </button>
        {showEvaluation && (
          <div className="form-grid" style={{ marginTop: 12 }}>
            <div className="field">
              <label>使用频率</label>
              <CustomSelect
                name="usageFrequency"
                value={usageFrequency}
                onChange={setUsageFrequency}
                options={[
                  { value: "", label: "选择使用频率" },
                  { value: "daily", label: "每天使用" },
                  { value: "weekly", label: "每周使用" },
                  { value: "monthly", label: "每月使用" },
                  { value: "rarely", label: "偶尔使用" },
                  { value: "unused", label: "闲置 / 未使用" }
                ]}
                className="full-width"
              />
            </div>
            <div className="field">
              <label>保留建议</label>
              <CustomSelect
                name="worthKeeping"
                value={worthKeeping}
                onChange={setWorthKeeping}
                options={[
                  { value: "", label: "选择建议保留" },
                  { value: "keep", label: "建议保留" },
                  { value: "observe", label: "观察中 / 待决定" },
                  { value: "cancel", label: "建议取消" }
                ]}
                className="full-width"
              />
            </div>
            <div className="field full">
              <label>综合评分</label>
              <div style={{ display: "flex", gap: 6, alignItems: "center", height: 38 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setValueRating(star === valueRating ? 0 : star)}
                    style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: star <= valueRating ? "#faad14" : "#bfbfbf" }}
                  >
                    <Icon name={star <= valueRating ? "star-fill" : "star-line"} size={20} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Group 7: Notes (General memo) */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="chat-3" size="card" />
          备注备忘
        </h3>
        <div className="form-grid">
          <div className="field full">
            <textarea
              className="textarea"
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="记录账号绑定邮箱、授权码等补充信息..."
            />
          </div>
        </div>
      </div>

    </form>
  );
}
