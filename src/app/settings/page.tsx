import { CurrencySettings } from "@/components/currency-settings";
import { ThemeSwitcher } from "@/components/theme-switcher";

export default function SettingsPage() {
  return <section aria-labelledby="settings-display-title">
    <div className="settings-detail-head"><h2 id="settings-display-title">显示偏好</h2><p>调整当前浏览器中的呈现方式，不修改已保存金额或业务数据。</p></div>
    <div className="card settings-section settings-preferences">
      <CurrencySettings />
      <ThemeSwitcher />
    </div>
  </section>;
}
