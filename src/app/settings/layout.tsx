import type { ReactNode } from "react";
import { SettingsNavigation } from "@/components/settings-navigation";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return <section className="settings-workspace">
    <div className="page-head"><div><h1>设置</h1><p>管理显示偏好、数据备份与外部连接。</p></div></div>
    <div className="settings-workspace-grid">
      <SettingsNavigation />
      <div className="settings-detail">{children}</div>
    </div>
  </section>;
}
