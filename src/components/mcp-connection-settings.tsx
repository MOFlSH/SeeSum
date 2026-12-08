"use client";

import { useEffect, useState } from "react";

export function McpConnectionSettings({ enabled, readOnly, scriptPath }: { enabled: boolean; readOnly: boolean; scriptPath: string }) {
  const [origin, setOrigin] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [testing, setTesting] = useState(false);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const endpoint = `${origin || "http://127.0.0.1:9668"}/api/mcp`;
  const credential = token || "替换为你的 SEESUM_MCP_TOKEN";
  const httpConfig = JSON.stringify({ mcpServers: { seesum: { type: "http", url: endpoint, headers: { Authorization: `Bearer ${credential}` } } } }, null, 2);
  const stdioConfig = JSON.stringify({ mcpServers: { seesum: { command: "node", args: [scriptPath], env: { SEESUM_MCP_URL: endpoint, SEESUM_MCP_TOKEN: credential } } } }, null, 2);

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setMessage("配置已复制"); }
    catch { setMessage("无法访问剪贴板，请选中下方配置手动复制"); }
  }
  async function testConnection() {
    setTesting(true); setMessage("");
    try {
      const response = await fetch("/api/mcp", {
        method: "POST", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "seesum-connection-test", version: "1.0.0" } } })
      });
      const data = await response.json();
      setMessage(response.ok && data.result?.serverInfo?.name === "seesum" ? "连接成功，可以在 AI agent 中添加 MCP 配置" : data.error?.message || data.error || "连接失败，请检查服务端令牌配置");
    } catch { setMessage("连接失败或超时，请确认 SeeSum 正在运行后重试"); }
    finally { setTesting(false); }
  }

  return <div className="settings-sections mcp-settings">
    <section className="card settings-section" aria-labelledby="mcp-status-title">
      <div className="settings-section-head"><div><h2 id="mcp-status-title">连接 AI agent</h2><p>在支持 MCP 的 AI 客户端中，通过对话录入、修改资产并保存图片处理结果。</p></div><span className={`pill${enabled ? " green" : ""}`}>{enabled ? (readOnly ? "已启用 · 只读" : "已启用 · 可编辑") : "尚未启用"}</span></div>
      <div className="settings-row"><div className="settings-row-copy"><strong>服务地址</strong><code className="mcp-endpoint">{endpoint}</code></div><button className="btn secondary btn-compact" onClick={() => copy(endpoint)}>复制地址</button></div>
      <div className="mcp-setup">
        <p>在项目根目录的 <code>.env.local</code> 中设置至少 32 字符的随机令牌，然后重启 SeeSum。客户端使用同一个令牌。</p>
        <pre><code>{"SEESUM_MCP_TOKEN=替换为至少32字符的随机令牌\n# 可选：仅允许读取资产\nSEESUM_MCP_READ_ONLY=false"}</code></pre>
        <p>可以运行下列命令生成令牌：</p><pre><code>{'node -e "console.log(require(\'node:crypto\').randomBytes(32).toString(\'hex\'))"'}</code></pre>
        <label className="mcp-token-label" htmlFor="mcp-client-token">客户端令牌</label>
        <div className="mcp-token-row"><input id="mcp-client-token" className="input" type="password" autoComplete="off" spellCheck={false} placeholder="输入服务端已配置的令牌" value={token} onChange={(event) => setToken(event.target.value)} /><button className="btn secondary" disabled={testing || token.trim().length < 32} onClick={testConnection}>{testing ? "测试中…" : "测试连接"}</button></div>
        <p className="mcp-help">仅用于本次连接测试和生成客户端配置，刷新页面后清除。</p>
        <p role="status" aria-live="polite" className="mcp-message">{message}</p>
      </div>
    </section>
    <section className="card settings-section" aria-labelledby="mcp-config-title">
      <div className="settings-section-head"><div><h2 id="mcp-config-title">添加到 AI 客户端</h2><p>根据客户端支持的连接方式复制配置；字段格式以客户端要求为准。</p></div></div>
      <div className="mcp-setup">
        <div className="mcp-config-head"><h3>HTTP 连接</h3><button className="btn secondary btn-compact" onClick={() => copy(httpConfig)}>复制 HTTP 配置</button></div><p>连接到当前运行中的 SeeSum，适用于支持 Streamable HTTP 与自定义请求头的客户端。</p><pre><code>{httpConfig}</code></pre>
        <div className="mcp-config-head"><h3>本地 stdio 连接</h3><button className="btn secondary btn-compact" onClick={() => copy(stdioConfig)}>复制 stdio 配置</button></div><p>与 SeeSum 运行在同一台电脑时使用，额外支持上传 agent 生成的本地图片。请确保客户端可以找到 Node.js。</p><pre><code>{stdioConfig}</code></pre>
      </div>
    </section>
    <section className="card settings-section" aria-labelledby="mcp-workflow-title">
      <div className="settings-section-head"><div><h2 id="mcp-workflow-title">通过对话管理资产</h2><p>识图和抠图由你接入的 AI agent 完成，SeeSum 保存记录与图片。</p></div></div>
      <div className="mcp-setup"><ul className="mcp-examples"><li>“根据这张订单截图创建资产，先给我核对名称、金额和购买日期。”</li><li>“把书房显示器的位置改为客厅，其他信息保持原样。”</li><li>“读取这件资产的原图，去掉背景，保留透明底并设为封面。”</li></ul><p>修改会先生成预览，并检查资产是否已被其他操作改动。删除只移入回收站。当前支持实物资产，订阅和游戏请继续在对应页面管理。</p><p className="mcp-help">AI agent 需要具备相应的视觉或图片编辑能力。上传图片本身不会执行抠图；资产照片和收据会提供给你选择的 AI 服务处理。</p></div>
    </section>
  </div>;
}
