import path from "node:path";
import { McpConnectionSettings } from "@/components/mcp-connection-settings";
import { mcpEnabled } from "@/lib/mcp/auth";

export const dynamic = "force-dynamic";

export default function McpSettingsPage() {
  return <section aria-labelledby="settings-mcp-title">
    <div className="settings-detail-head"><h2 id="settings-mcp-title">AI 与 MCP</h2><p>让 AI agent 连接你的资产记录。</p></div>
    <McpConnectionSettings enabled={mcpEnabled()} readOnly={process.env.SEESUM_MCP_READ_ONLY === "true"} scriptPath={path.join(process.cwd(), "scripts", "mcp-stdio.mjs")} />
  </section>;
}
