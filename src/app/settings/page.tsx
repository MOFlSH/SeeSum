import Link from "next/link";
import { Icon } from "@/components/icon";
import { CurrencySettings } from "@/components/currency-settings";

export default function SettingsPage() {
  return (
    <section>
      <div className="page-head">
        <div><div className="eyebrow">本地优先</div><h1>设置</h1><p>基础设置、备份导出与后续管理员密码入口预留。</p></div>
      </div>
      <div className="grid cols-2">
        <CurrencySettings />
        <Link className="card" href="/settings/game-integrations" style={{ textDecoration: "none", color: "inherit" }}>
          <h2>游戏数据源</h2>
          <p>管理 Steam Web API、RAWG、IGDB 的本地 API 配置，用于游戏搜索、封面补全和 Steam 库导入。</p>
          <div className="button-row">
            <span className="pill green"><Icon name="gamepad-line" size="tag" />游戏管理</span>
            <span className="btn secondary btn-compact"><Icon name="arrow-right-s-line" size="card" />前往配置</span>
          </div>
        </Link>
        <div className="card">
          <h2>数据备份</h2>
          <p>导出 JSON 备份，包含资产、分类、标签、位置、附件索引与维护记录。</p>
          <Link className="btn" href="/api/export"><Icon name="download-2" size="card" />导出 JSON</Link>
        </div>
        <div className="card">
          <h2>安全设置预留</h2>
          <p>第一版不启用登录，后续可以在这里接入管理员密码与本地会话。</p>
          <div className="button-row"><span className="pill"><Icon name="lock-password" size="tag" />未启用</span><span className="pill green"><Icon name="shield-check" size="tag" />本地部署</span></div>
        </div>
        <div className="card">
          <h2>导入导出</h2>
          <p>CSV、完整备份包和附件目录打包已预留为 v0.2 迭代项。</p>
        </div>
        <div className="card">
          <h2>关于 SeeSum</h2>
          <p>悉数 SeeSum v0.1，桌面优先的个人实物资产管理工具。</p>
        </div>
      </div>
    </section>
  );
}
