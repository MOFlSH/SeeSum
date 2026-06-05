"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";

export function CurrencySettings() {
  const router = useRouter();
  const [rounding, setRounding] = useState(false);

  useEffect(() => {
    const match = document.cookie.match(/(?:^|; )seesum_currency_rounding=([^;]*)/);
    setRounding(match ? match[1] === "true" : false);
  }, []);

  function handleToggle(value: boolean) {
    setRounding(value);
    // Set cookie to expire in 1 year
    document.cookie = `seesum_currency_rounding=${value}; path=/; max-age=31536000; SameSite=Lax`;
    // Refresh page to apply formatting globally
    router.refresh();
  }

  return (
    <div className="card">
      <h2>价格小数显示</h2>
      <p>控制系统内所有资产价格、费用、账单的金额显示格式。</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 14 }}>
        <div className="seesum-switch-container full" style={{ padding: "4px 0" }}>
          <div className="seesum-switch-info">
            <span className="seesum-switch-title" style={{ fontSize: 14, fontWeight: 500, color: "var(--forest)" }}>开启价格四舍五入取整</span>
            <span className="seesum-switch-desc" style={{ marginTop: 2 }}>
              {rounding ? "当前：整元显示 (例如：¥124)" : "当前：显示最多两位小数 (例如：¥123.58)"}
            </span>
          </div>
          <label className="seesum-switch">
            <input
              type="checkbox"
              checked={rounding}
              onChange={(e) => handleToggle(e.target.checked)}
            />
            <span className="seesum-switch-slider"></span>
          </label>
        </div>
      </div>
    </div>
  );
}
