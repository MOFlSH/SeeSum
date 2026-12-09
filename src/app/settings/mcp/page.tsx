import path from "node:path";
import { McpConnectionSettings } from "@/components/mcp-connection-settings";
import { getMcpSettingsView } from "@/lib/mcp/config";

export const dynamic = "force-dynamic";

export default async function McpSettingsPage() {
  const settings = await getMcpSettingsView();
  return <section aria-labelledby="settings-mcp-title">
    <div className="settings-detail-head"><h2 id="settings-mcp-title">AI 与 MCP</h2><p>让 AI agent 连接你的资产记录。</p></div>
    <McpConnectionSettings initial={settings} scriptPath={path.join(process.cwd(), "scripts", "mcp-stdio.mjs")} />
  </section>;
}
