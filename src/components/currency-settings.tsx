"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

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
    <div className="settings-row settings-currency-row">
      <div className="settings-row-copy">
        <strong>价格小数显示</strong>
        <span>控制资产价格、费用和账单的显示格式，仅保存在当前浏览器，不改变已保存金额或计算精度。</span>
        <small id="currency-rounding-description">
          {rounding
            ? "当前：整元显示（例如：¥124）；原始金额仍按 ¥123.58 保存和计算。"
            : "当前：显示最多两位小数（例如：¥123.58）；切换不会改动已保存金额。"}
        </small>
      </div>
      <label className="seesum-switch" htmlFor="currency-rounding">
        <input
          id="currency-rounding"
          type="checkbox"
          checked={rounding}
          aria-label="价格四舍五入取整显示"
          aria-describedby="currency-rounding-description"
          onChange={(e) => handleToggle(e.target.checked)}
        />
        <span className="seesum-switch-slider"></span>
      </label>
    </div>
  );
}
