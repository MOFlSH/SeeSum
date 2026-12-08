"use client";

import { ViewportPortal } from "@/components/viewport-portal";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import type { SubscriptionBillDTO } from "@/lib/subscription-service";

type Props = {
  subscriptionId: string;
  subscriptionName: string;
  initialBill?: SubscriptionBillDTO | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
};

const statusOptions = [
  { value: "paid", label: "已支付" },
  { value: "upcoming", label: "待支付 / 预估" },
  { value: "failed", label: "扣费失败" },
  { value: "refunded", label: "已退款" },
  { value: "skipped", label: "已跳过" }
];

export function SubscriptionBillDrawer({
  subscriptionId,
  subscriptionName,
  initialBill,
  onClose,
  onSaved
}: Props) {
  const router = useRouter();
  const isEdit = Boolean(initialBill);
  
  const [amount, setAmount] = useState(String(initialBill?.amount ?? ""));
  const [billDate, setBillDate] = useState(isoDate(initialBill?.billDate) || todayDate());
  const [periodStart, setPeriodStart] = useState(isoDate(initialBill?.periodStart) || "");
  const [periodEnd, setPeriodEnd] = useState(isoDate(initialBill?.periodEnd) || "");
  const [status, setStatus] = useState(initialBill?.status ?? "paid");
  const [paymentMethod, setPaymentMethod] = useState(initialBill?.paymentMethod ?? "");
  const [note, setNote] = useState(initialBill?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const title = isEdit ? "编辑账单记录" : "记录扣费";
  const subtitle = isEdit
    ? `修改 ${subscriptionName} 的账单流水`
    : `为 ${subscriptionName} 添加一条扣费记录`;
  
  const formId = "subscription-bill-form";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    const numericAmount = Number(amount || 0);

    if (!billDate) nextErrors.billDate = "请选择扣费日期。";
    if (!amount.trim()) nextErrors.amount = "请输入金额。";
    if (Number.isNaN(numericAmount) || numericAmount < 0) {
      nextErrors.amount = "请输入有效金额，且不能为负数。";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      billDate,
      amount: numericAmount,
      currency: "CNY",
      periodStart: periodStart || null,
      periodEnd: periodEnd || null,
      status,
      paymentMethod: paymentMethod || null,
      note: note || null
    };

    setSaving(true);
    try {
      const endpoint = isEdit
        ? `/api/subscriptions/${subscriptionId}/bills/${initialBill?.id}`
        : `/api/subscriptions/${subscriptionId}/bills`;

      const res = await fetch(endpoint, {
        method: isEdit ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(errorData?.error ?? "保存失败，请稍后再试。");
      }

      onSaved?.(isEdit ? "账单记录已修改" : "扣费记录已添加");
      onClose();
      router.refresh();
    } catch (e: any) {
      setErrors({ submit: e.message || "保存失败，请稍后再试。" });
    } finally {
      setSaving(false);
    }
  }

  return <ViewportPortal>
    <div className="record-drawer-backdrop">
      <aside className="record-drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="record-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="record-icon-btn" onClick={onClose} type="button" aria-label="关闭">
            <Icon name="close" size="card" />
          </button>
        </header>

        <form className="asset-drawer-form" id={formId} onSubmit={submit} style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 24px" }}>
          {/* Group 1: 账单配置 */}
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="coins-line" size="card" />
              账单配置
            </h3>
            <p className="subscription-bill-entry-note">新一期续费填写本次支付；历史补录填写过去实际发生的扣费。两种情况都请使用真实扣费日期和金额，下一栏再补充对应服务期。</p>
            <div className="form-grid">
              <div className="field">
                <label>扣费金额</label>
                <div className="record-money-input">
                  <span>¥</span>
                  <input
                    name="amount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    required
                    autoFocus
                  />
                </div>
                <span className="field-hint">已支付状态才会计入累计已付；待支付 / 预估只保留为记录。</span>
                {errors.amount && <span className="record-error">{errors.amount}</span>}
              </div>

              <DatePicker
                error={errors.billDate}
                label="扣费日期"
                name="billDate"
                onChange={setBillDate}
                value={billDate}
              />

              <div className="field full">
                <label>账单状态</label>
                <CustomSelect
                  value={status}
                  onChange={(val) => setStatus(val as any)}
                  options={statusOptions}
                  className="full-width"
                />
              </div>
            </div>
          </div>

          {/* Group 2: 服务期 */}
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="calendar-todo-line" size="card" />
              服务期（可选）
            </h3>
            <p className="subscription-bill-entry-note">新一期续费请填写本次权益覆盖区间；补录历史账单请填写实际服务期。留空会显示“未填写”，系统不会用扣费日期猜测服务期。</p>
            <div className="form-grid">
              <DatePicker
                name="periodStart"
                label="服务期起始日期"
                onChange={setPeriodStart}
                value={periodStart}
              />
              <DatePicker
                name="periodEnd"
                label="服务期截止日期"
                onChange={setPeriodEnd}
                value={periodEnd}
              />
            </div>
          </div>

          {/* Group 3: 交易与备注 */}
          <div className="form-section">
            <h3 className="section-title">
              <Icon name="bank-card-2-line" size="card" />
              交易与备注
            </h3>
            <div className="form-grid">
              <div className="field full">
                <label>付款方式</label>
                <input
                  className="input"
                  name="paymentMethod"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  placeholder="例如 微信支付、支付宝、信用卡、Apple Pay"
                />
              </div>

              <div className="field full">
                <label>备注说明</label>
                <textarea
                  className="textarea"
                  name="note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="补充说明该笔账单的交易详情..."
                />
              </div>
            </div>
          </div>

          {errors.submit && <span className="record-error full">{errors.submit}</span>}
        </form>

        <footer className="record-drawer-footer">
          <button className="btn secondary" onClick={onClose} type="button">
            取消
          </button>
          <button className="btn" disabled={saving} form={formId} type="submit">
            {saving ? "保存中" : isEdit ? "修改记录" : "记录扣费"}
          </button>
        </footer>
      </aside>
    </div>
  </ViewportPortal>;
}
