"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, FormEvent, RefObject } from "react";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { LocationTreeSelect } from "@/components/location-tree-select";
import { CustomSelect } from "@/components/custom-select";
import { targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import { lifecycleDateField, lifecycleDateLabels, signedDaysBetween } from "@/lib/date";
import type { Asset, Category, Location, Tag } from "@/lib/types";
import { Icon } from "@/components/icon";

/**
 * 快速新建标签时写入数据库的默认色。这是持久化的用户数据，不是主题表面色，
 * 因此不能换成 CSS 变量；改动会同时影响已有标签的观感。
 */
const DEFAULT_QUICK_TAG_COLOR = "#d8eadf";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
  focusTargetGoal?: boolean;
  initialCategoryId?: string;
  /** 由抽屉持有，用于比较未保存修改。 */
  formRef?: RefObject<HTMLFormElement | null>;
  onBusyChange?: (busy: boolean) => void;
};

export function AssetForm({ asset, meta, onClose, onSaved, focusTargetGoal = false, initialCategoryId = "", formRef, onBusyChange }: Props) {
  const fieldIdPrefix = useId();
  const contextualCategoryId = meta.categories.some((category) => category.id === initialCategoryId && category.name !== "软件服务" && category.isEnabled)
    ? initialCategoryId
    : "";
  const initialTargetType = asset?.targetType ?? (asset?.targetDailyCost ? "DAILY_COST" : "");
  const initialTargetUnit = asset?.targetUnit ?? "DAY";
  const initialTargetValue = asset?.targetValue ?? (initialTargetType === "DAILY_COST" && asset?.targetDailyCost ? Number(asset.targetDailyCost) : "");
  const [targetType, setTargetType] = useState<string>(initialTargetType);
  const [targetUnit, setTargetUnit] = useState<string>(initialTargetUnit);
  const [targetValue, setTargetValue] = useState<string | number>(initialTargetValue);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [localTags, setLocalTags] = useState<Tag[]>(meta.tags);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(asset?.tags.map((item) => item.tag.id) ?? []);
  const [quickTagName, setQuickTagName] = useState("");
  const [quickTagGroup, setQuickTagGroup] = useState("使用场景");
  const [locationId, setLocationId] = useState(asset?.location?.id ?? "");
  const [categoryId, setCategoryId] = useState<string>(asset?.category?.id ?? contextualCategoryId);
  const [status, setStatus] = useState<string>(asset?.status ?? "ACTIVE");
  const targetGoalRef = useRef<HTMLDivElement>(null);
  const errorId = `${fieldIdPrefix}-form-error`;

  const handleTargetTypeChange = (newType: string) => {
    setTargetType(newType);
    if (newType === "DAILY_COST") {
      setTargetUnit("DAY");
      setTargetValue("");
    } else if (newType === "DAYS") {
      setTargetUnit("YEAR");
      setTargetValue("");
    } else {
      setTargetUnit("DAY");
      setTargetValue("");
    }
  };

  useEffect(() => {
    if (!focusTargetGoal) return;
    window.setTimeout(() => {
      targetGoalRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 120);
  }, [focusTargetGoal]);

  useEffect(() => {
    onBusyChange?.(saving);
  }, [onBusyChange, saving]);

  useEffect(() => {
    setLocalTags(meta.tags);
    setSelectedTagIds(asset?.tags.map((item) => item.tag.id) ?? []);
    setLocationId(asset?.location?.id ?? "");
    setCategoryId(asset?.category?.id ?? contextualCategoryId);
    setStatus(asset?.status ?? "ACTIVE");
  }, [asset?.id, contextualCategoryId, meta.tags]);

  const tagGroups = localTags.reduce<Record<string, Tag[]>>((groups, tag) => {
    const group = tag.group || "未分组";
    groups[group] = [...(groups[group] ?? []), tag];
    return groups;
  }, {});

  // 新切换为已结束状态时默认今天；历史已结束但缺日期的记录保持空白，提示用户明确补充。
  function lifecycleDefault(field: "retiredDate" | "soldDate" | "lostDate", value: string) {
    return isoDate(asset?.[field]) || (asset?.status === value ? "" : todayDate());
  }

  function toggleTag(tagId: string) {
    setSelectedTagIds((ids) => ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId]);
  }

  async function quickCreateTag() {
    const name = quickTagName.trim();
    if (!name) return;
    const res = await fetch("/api/taxonomy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "tag", name, group: quickTagGroup, color: DEFAULT_QUICK_TAG_COLOR })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "新增标签失败");
      return;
    }
    const tag = await res.json();
    setLocalTags((items) => [...items, tag]);
    setSelectedTagIds((ids) => [...ids, tag.id]);
    setQuickTagName("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // React 19 的 form action 会在 action 完成后自动重置非受控字段，
    // 保存失败时也会清空输入。这里用 onSubmit + preventDefault 自己控制提交，
    // 让失败后用户可以直接在原输入上重试。
    event.preventDefault();
    if (savingRef.current) return;
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries()) as Record<string, string>;
    const nextStatus = payload.status || "ACTIVE";
    const lifecycleField = lifecycleDateField(nextStatus);
    if (lifecycleField && !payload[lifecycleField]) {
      setError(`请补充${lifecycleDateLabels[nextStatus]}`);
      return;
    }
    if (payload.purchaseDate && lifecycleField && payload[lifecycleField]) {
      if ((signedDaysBetween(payload.purchaseDate, payload[lifecycleField]) ?? 0) < 0) {
        setError("结束日期不能早于购买日期");
        return;
      }
    }
    const tagIds = formData.getAll("tagIds").map(String);
    const body = {
      ...payload,
      tagIds,
      isSubscription: false,
      price: Number(payload.price ?? 0),
      soldPrice: payload.soldPrice ? Number(payload.soldPrice) : null,
      targetType: payload.targetType || null,
      targetValue: payload.targetType && payload.targetValue ? Number(payload.targetValue) : null,
      targetUnit: payload.targetType ? payload.targetUnit : null,
      targetDailyCost: targetDailyCostFromGoal({
        targetType: payload.targetType,
        targetValue: payload.targetValue,
        targetUnit: payload.targetUnit,
        totalCost: Number(payload.price ?? 0)
      })
    };
    
    savingRef.current = true;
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
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="asset-drawer-form" aria-describedby={error ? errorId : undefined}>
      {/* Sticky Header inside form */}
      <div className="drawer-header-sticky">
        <div>
          <div className="eyebrow">{asset ? "修改资产" : "录入资产"}</div>
          <h1>实物资产</h1>
        </div>
        <div className="drawer-header-actions" style={{ display: "flex", gap: "12px" }}>
          <button className="btn secondary" onClick={onClose} type="button" disabled={saving}>
            取消
          </button>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon name="loader-4" className="seesum-spinner" />
                保存中
              </span>
            ) : "保存"}
          </button>
        </div>
      </div>

      {error && (
        <div id={errorId} className="form-error-banner" role="alert">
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
            <label htmlFor={`${fieldIdPrefix}-name`}>名称</label>
            <input id={`${fieldIdPrefix}-name`} className="input" name="name" required defaultValue={asset?.name ?? ""} placeholder="例如 MacBook Pro 14" data-dialog-autofocus />
          </div>
          <div className="field full">
            <label htmlFor={`${fieldIdPrefix}-description`}>描述</label>
            <textarea id={`${fieldIdPrefix}-description`} className="textarea" name="description" defaultValue={asset?.description ?? ""} placeholder="关于该资产的补充描述" />
          </div>
          <div className="field">
            <label htmlFor={`${fieldIdPrefix}-category`}>分类</label>
            <CustomSelect
              id={`${fieldIdPrefix}-category`}
              name="categoryId"
              value={categoryId}
              onChange={setCategoryId}
              ariaLabel="分类"
              options={[
                { value: "", label: "未分类" },
                ...meta.categories.filter((c) => c.name !== "软件服务" && (c.isEnabled || c.id === asset?.category?.id)).map((item) => ({
                  value: item.id,
                  label: item.name
                }))
              ]}
              className="full-width"
            />
          </div>
          <div className="field">
            <label htmlFor={`${fieldIdPrefix}-status`}>状态</label>
            <CustomSelect
              id={`${fieldIdPrefix}-status`}
              name="status"
              value={status}
              onChange={setStatus}
              ariaLabel="状态"
              options={[
                { value: "ACTIVE", label: "服役中" },
                { value: "RETIRED", label: "已退役" },
                { value: "SOLD", label: "已卖出" },
                { value: "LOST", label: "丢失" }
              ]}
              className="full-width"
            />
          </div>
        </div>
      </div>

      {/* Group 2: Acquisition Info */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="wallet" size="card" />
          采购与财务
        </h3>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={`${fieldIdPrefix}-price`}>购买价格</label>
            <input id={`${fieldIdPrefix}-price`} className="input" name="price" type="number" step="0.01" defaultValue={asset?.price ?? 0} />
          </div>
          <DatePicker label="购买日期" name="purchaseDate" defaultValue={isoDate(asset?.purchaseDate)} />
          <div className="field">
            <label htmlFor={`${fieldIdPrefix}-purchase-channel`}>购买渠道</label>
            <input id={`${fieldIdPrefix}-purchase-channel`} className="input" name="purchaseChannel" defaultValue={asset?.purchaseChannel ?? ""} placeholder="例如 线上电商、线下门店" />
          </div>
          <div className="field">
            <label htmlFor={`${fieldIdPrefix}-order-number`}>订单号</label>
            <input id={`${fieldIdPrefix}-order-number`} className="input" name="orderNumber" defaultValue={asset?.orderNumber ?? ""} />
          </div>
        </div>
      </div>

      {/* Group 3: Hardware & Identity */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="shield-check" size="card" />
          硬件与位置
        </h3>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={`${fieldIdPrefix}-serial-number`}>序列号</label>
            <input id={`${fieldIdPrefix}-serial-number`} className="input" name="serialNumber" defaultValue={asset?.serialNumber ?? ""} />
          </div>
          <DatePicker label="保修到期" name="warrantyExpireDate" defaultValue={isoDate(asset?.warrantyExpireDate)} />
          <div className="field full">
            <LocationTreeSelect id={`${fieldIdPrefix}-location`} locations={meta.locations} value={locationId} onChange={setLocationId} name="locationId" label="存放位置" />
          </div>
        </div>
      </div>

      {/* Group 4: Lifecycle Info */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="history" size="card" />
          资产变动状态
        </h3>
        <div className="form-grid">
          {status === "ACTIVE" && (
            <div className="field full" style={{ color: "var(--muted)", fontSize: "13px", padding: "4px 0", lineHeight: "1.5" }}>
              服役中资产暂无变动状态记录。可在「基础信息」中切换状态为已退役、已卖出或丢失以记录相关日期。
            </div>
          )}
          {status === "RETIRED" && (
            <DatePicker label="退役日期" name="retiredDate" defaultValue={lifecycleDefault("retiredDate", "RETIRED")} required />
          )}
          {status === "SOLD" && (
            <>
              <DatePicker label="卖出日期" name="soldDate" defaultValue={lifecycleDefault("soldDate", "SOLD")} required />
              <div className="field">
                <label htmlFor={`${fieldIdPrefix}-sold-price`}>卖出价格</label>
                <input id={`${fieldIdPrefix}-sold-price`} className="input" name="soldPrice" type="number" step="0.01" defaultValue={asset?.soldPrice ?? ""} />
              </div>
            </>
          )}
          {status === "LOST" && (
            <DatePicker label="丢失日期" name="lostDate" defaultValue={lifecycleDefault("lostDate", "LOST")} required />
          )}
        </div>
      </div>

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
              <div className="asset-quick-tag" style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <input className="input" value={quickTagName} onChange={(event) => setQuickTagName(event.target.value)} placeholder="快速新增标签" aria-label="快速新增标签名称" style={{ flex: 1 }} />
                <CustomSelect
                  value={quickTagGroup}
                  onChange={setQuickTagGroup}
                  ariaLabel="标签分组"
                  options={[
                    { value: "使用频率", label: "使用频率" },
                    { value: "价值判断", label: "价值判断" },
                    { value: "使用场景", label: "使用场景" },
                    { value: "风险提醒", label: "风险提醒" }
                  ]}
                  style={{ width: "110px", flexShrink: 0 }}
                />
                <button className="btn secondary" type="button" onClick={quickCreateTag} style={{ flexShrink: 0 }}><Icon name="add" size="tag" />新增</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Group 6: Target Cost Goal */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="focus-3" size="card" />
          使用成本目标
        </h3>
        <div className="form-grid">
          <div className={`field target-goal-anchor ${targetType ? "" : "full"} ${focusTargetGoal ? "highlight" : ""}`} ref={targetGoalRef}>
            <label htmlFor={`${fieldIdPrefix}-target-type`}>使用成本目标</label>
            <CustomSelect
              id={`${fieldIdPrefix}-target-type`}
              name="targetType"
              value={targetType}
              onChange={handleTargetTypeChange}
              options={[
                { value: "", label: "不设定目标" },
                { value: "DAILY_COST", label: "目标持有成本（金额）" },
                { value: "DAYS", label: "目标使用寿命（期限）" }
              ]}
              className="full-width"
            />
          </div>

          {targetType && (
            <div className="field">
              <label htmlFor={`${fieldIdPrefix}-target-value`}>
                {targetType === "DAILY_COST" ? "目标持有成本" : "目标使用寿命"}
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  className="input"
                  id={`${fieldIdPrefix}-target-value`}
                  name="targetValue"
                  type="number"
                  step={targetType === "DAILY_COST" ? "0.01" : "1"}
                  min={targetType === "DAILY_COST" ? "0.01" : "1"}
                  required
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  placeholder={targetType === "DAILY_COST" ? "例如 10" : "例如 365"}
                  style={{ flex: 1 }}
                />
                <CustomSelect
                  name="targetUnit"
                  value={targetUnit}
                  onChange={setTargetUnit}
                  options={targetType === "DAILY_COST" ? [
                    { value: "HOUR", label: "元/小时" },
                    { value: "DAY", label: "元/天" },
                    { value: "MONTH", label: "元/月" },
                    { value: "YEAR", label: "元/年" }
                  ] : [
                    { value: "HOUR", label: "小时" },
                    { value: "DAY", label: "天" },
                    { value: "MONTH", label: "月" },
                    { value: "YEAR", label: "年" }
                  ]}
                  style={{ width: "90px", flexShrink: 0 }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Group 7: Notes */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="chat-3" size="card" />
          备注说明
        </h3>
        <div className="form-grid">
          <div className="field full">
            <label htmlFor={`${fieldIdPrefix}-notes`}>备注</label>
            <textarea id={`${fieldIdPrefix}-notes`} className="textarea" name="notes" defaultValue={asset?.notes ?? ""} placeholder="其他需要记录的信息..." />
          </div>
        </div>
      </div>
      
      <input type="hidden" name="coverImage" defaultValue={asset?.coverImage ?? ""} />
    </form>
  );
}
