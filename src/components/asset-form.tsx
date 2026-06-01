"use client";

import { useEffect, useRef, useState } from "react";
import { DatePicker, isoDate } from "@/components/date-picker";
import { targetDailyCostFromGoal } from "@/lib/daily-cost-analysis";
import type { Asset, Category, Location, Tag } from "@/lib/types";

type Props = {
  asset?: Asset | null;
  meta: { categories: Category[]; tags: Tag[]; locations: Location[] };
  onClose: () => void;
  onSaved: () => void;
  focusTargetGoal?: boolean;
};

export function AssetForm({ asset, meta, onClose, onSaved, focusTargetGoal = false }: Props) {
  const initialTargetType = asset?.targetType ?? (asset?.targetDailyCost ? "DAILY_COST" : "");
  const initialTargetUnit = asset?.targetUnit ?? "DAY";
  const initialTargetValue = asset?.targetValue ?? (initialTargetType === "DAILY_COST" && asset?.targetDailyCost ? Number(asset.targetDailyCost) : "");
  const [targetType, setTargetType] = useState<string>(initialTargetType);
  const [targetUnit, setTargetUnit] = useState<string>(initialTargetUnit);
  const [targetValue, setTargetValue] = useState<string | number>(initialTargetValue);
  const targetGoalRef = useRef<HTMLDivElement>(null);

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

  async function submit(formData: FormData) {
    const payload = Object.fromEntries(formData.entries()) as Record<string, string>;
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
    
    await fetch(asset ? `/api/assets/${asset.id}` : "/api/assets", {
      method: asset ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    onSaved();
  }

  return (
    <form action={submit} className="form-grid">
      <div className="field full">
        <label>名称</label>
        <input className="input" name="name" required defaultValue={asset?.name ?? ""} placeholder="例如 MacBook Pro 14" />
      </div>
      <div className="field full">
        <label>描述</label>
        <textarea className="textarea" name="description" defaultValue={asset?.description ?? ""} placeholder="关于该资产的补充描述" />
      </div>
      <div className="field">
        <label>分类</label>
        <select className="select" name="categoryId" defaultValue={asset?.category?.id ?? meta.categories.find((c) => c.name !== "软件服务" && c.enabled)?.id ?? ""}>
          <option value="">未分类</option>
          {meta.categories.filter((c) => c.name !== "软件服务").map((item) => (
            <option value={item.id} key={item.id}>{item.name}</option>
          ))}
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
        <label>购买价格</label>
        <input className="input" name="price" type="number" step="0.01" defaultValue={asset?.price ?? 0} />
      </div>
      <DatePicker label="购买日期" name="purchaseDate" defaultValue={isoDate(asset?.purchaseDate)} />
      <div className="field">
        <label>购买渠道</label>
        <input className="input" name="purchaseChannel" defaultValue={asset?.purchaseChannel ?? ""} placeholder="例如 线上电商、线下门店" />
      </div>
      <div className="field">
        <label>订单号</label>
        <input className="input" name="orderNumber" defaultValue={asset?.orderNumber ?? ""} />
      </div>
      <div className="field">
        <label>序列号</label>
        <input className="input" name="serialNumber" defaultValue={asset?.serialNumber ?? ""} />
      </div>
      <DatePicker label="保修到期" name="warrantyExpireDate" defaultValue={isoDate(asset?.warrantyExpireDate)} />
      <div className="field">
        <label>存放位置</label>
        <select className="select" name="locationId" defaultValue={asset?.location?.id ?? ""}>
          <option value="">未设置</option>
          {meta.locations.map((item) => (
            <option value={item.id} key={item.id}>{item.parent ? `${item.parent.name} / ${item.name}` : item.name}</option>
          ))}
        </select>
      </div>
      <DatePicker label="退役日期" name="retiredDate" defaultValue={isoDate(asset?.retiredDate)} />
      <DatePicker label="卖出日期" name="soldDate" defaultValue={isoDate(asset?.soldDate)} />
      <div className="field">
        <label>卖出价格</label>
        <input className="input" name="soldPrice" type="number" step="0.01" defaultValue={asset?.soldPrice ?? ""} />
      </div>
      <DatePicker label="丢失日期" name="lostDate" defaultValue={isoDate(asset?.lostDate)} />
      
      <input type="hidden" name="coverImage" defaultValue={asset?.coverImage ?? ""} />
      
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
      
      <div className={`field target-goal-anchor ${focusTargetGoal ? "highlight" : ""}`} ref={targetGoalRef}>
        <label>使用成本目标</label>
        <select
          className="select"
          name="targetType"
          value={targetType}
          onChange={(e) => handleTargetTypeChange(e.target.value)}
        >
          <option value="">不设定目标</option>
          <option value="DAILY_COST">目标持有成本（金额）</option>
          <option value="DAYS">目标使用寿命（期限）</option>
        </select>
      </div>

      <div className="field">
        {targetType ? (
          <>
            <label>
              {targetType === "DAILY_COST" ? "目标持有成本" : "目标使用寿命"}
            </label>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                className="input"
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
              <select
                className="select"
                name="targetUnit"
                value={targetUnit}
                onChange={(e) => setTargetUnit(e.target.value)}
                style={{ width: "90px", flexShrink: 0 }}
              >
                {targetType === "DAILY_COST" ? (
                  <>
                    <option value="HOUR">元/小时</option>
                    <option value="DAY">元/天</option>
                    <option value="MONTH">元/月</option>
                    <option value="YEAR">元/年</option>
                  </>
                ) : (
                  <>
                    <option value="HOUR">小时</option>
                    <option value="DAY">天</option>
                    <option value="MONTH">月</option>
                    <option value="YEAR">年</option>
                  </>
                )}
              </select>
            </div>
          </>
        ) : (
          <>
            <label style={{ opacity: 0.5 }}>目标值</label>
            <input className="input" disabled placeholder="选择目标类型后输入" />
          </>
        )}
      </div>

      <div className="field full">
        <label>备注</label>
        <textarea className="textarea" name="notes" defaultValue={asset?.notes ?? ""} placeholder="其他需要记录的信息..." />
      </div>
      
      <div className="full button-row" style={{ marginTop: 12 }}>
        <button className="btn" type="submit">保存资产</button>
        <button className="btn secondary" onClick={onClose} type="button">取消</button>
      </div>
    </form>
  );
}
