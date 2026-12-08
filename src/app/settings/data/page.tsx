import Link from "next/link";
import { Icon } from "@/components/icon";
import { BUSINESS_BACKUP_FORMAT_VERSION } from "@/lib/backup-service";

export default function DataSettingsPage() {
  return <section aria-labelledby="settings-backup-title">
    <div className="settings-detail-head"><h2 id="settings-backup-title">数据与备份</h2><p>导出当前业务数据快照，下载完成后请将文件保存到可靠位置。</p></div>
    <div className="card settings-section settings-backup-detail">
      <div className="settings-row settings-backup-row">
        <div className="settings-row-copy"><strong>JSON 业务备份</strong><span>格式 v{BUSINESS_BACKUP_FORMAT_VERSION} · 包含实物资产、订阅账单、游戏档案、分类、标签、位置、提醒及维护 / 附加项记录。</span></div>
        <Link className="btn" href="/api/export"><Icon name="download-2" size="card" />导出 JSON</Link>
      </div>
      <div className="settings-facts" aria-label="备份说明">
        <div><span>附件</span><strong>仅保留附件索引和路径</strong><small>附件文件本身不包含在 JSON 内，需单独保留上传目录。</small></div>
        <div><span>恢复</span><strong>当前没有页面内恢复入口</strong><small>导出文件不会自动写回数据库，也不会被称为“已安全备份”。</small></div>
      </div>
    </div>
  </section>;
}
