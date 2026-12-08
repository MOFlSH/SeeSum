import { Icon } from "@/components/icon";

export default function AboutSettingsPage() {
  return <section aria-labelledby="settings-about-title">
    <div className="settings-detail-head"><h2 id="settings-about-title">关于 SeeSum</h2><p>悉数 SeeSum v0.1，桌面优先的个人资产、订阅服务与游戏记录工具。</p></div>
    <div className="card settings-section">
      <div className="settings-about-notes">
        <div className="settings-note-row"><Icon name="shield-check" size="card" /><span><strong>本地部署</strong>数据保存在本机；当前未启用登录或管理员密码。</span></div>
        <div className="settings-note-row"><Icon name="information-line" size="card" /><span><strong>能力边界</strong>CSV 导入、完整附件包和页面内恢复尚未提供，不作为可配置功能展示。</span></div>
      </div>
    </div>
  </section>;
}
