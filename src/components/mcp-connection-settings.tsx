"use client";

import { useEffect, useState } from "react";
import type { McpSettingsView } from "@/lib/mcp/config";

type PendingAction = "" | "enable" | "rotate" | "disable" | "set-read-only" | "reveal";

function clientConfig(kind: "http" | "stdio", token: string, endpoint: string, scriptPath: string) {
  if (kind === "http") {
    return JSON.stringify({ mcpServers: { seesum: { type: "http", url: endpoint, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
  }
  return JSON.stringify({ mcpServers: { seesum: { command: "node", args: [scriptPath], env: { SEESUM_MCP_URL: endpoint, SEESUM_MCP_TOKEN: token } } } }, null, 2);
}

export function McpConnectionSettings({ initial, scriptPath }: { initial: McpSettingsView; scriptPath: string }) {
  const [settings, setSettings] = useState(initial);
  const [origin, setOrigin] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [readOnlyDraft, setReadOnlyDraft] = useState(initial.readOnly);
  const [pending, setPending] = useState<PendingAction>("");
  const [confirm, setConfirm] = useState<"" | "rotate" | "disable">("");
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { setOrigin(window.location.origin); }, []);
  useEffect(() => {
    if (settings.enabled) return;
    setToken(null);
    setShowToken(false);
    setConfirm("");
  }, [settings.enabled]);

  const endpoint = `${origin || "http://127.0.0.1:9668"}/api/mcp`;
  const credential = showToken && token ? token : "••••••••";
  const httpConfig = clientConfig("http", credential, endpoint, scriptPath);
  const stdioConfig = clientConfig("stdio", credential, endpoint, scriptPath);

  async function post(action: Exclude<PendingAction, "">, payload: Record<string, unknown> = {}) {
    setPending(action);
    setMessage("");
    try {
      const response = await fetch("/api/settings/mcp", {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload })
      });
      const data = await response.json().catch(() => ({})) as { settings?: McpSettingsView; token?: string; error?: string };
      if (!response.ok) {
        setMessage(data.error || "操作失败，请重试");
        return null;
      }
      if (data.settings) setSettings(data.settings);
      if (typeof data.token === "string") setToken(data.token);
      return data;
    } catch {
      setMessage("网络异常或请求超时，请确认 SeeSum 正在运行后重试");
      return null;
    } finally {
      setPending("");
    }
  }

  async function copyText(value: string, success: string) {
    try { await navigator.clipboard.writeText(value); setMessage(success); }
    catch { setMessage("无法访问剪贴板，请选中下方配置手动复制"); }
  }

  async function currentToken() {
    if (token) return token;
    const data = await post("reveal");
    return data?.token ?? null;
  }

  async function enable() {
    const data = await post("enable", { readOnly: readOnlyDraft });
    if (!data) return;
    setShowToken(true);
    setMessage("MCP 已开启，配置立即生效，无需重启 SeeSum。复制令牌后添加到 AI 客户端。");
  }

  async function toggleReadOnly(next: boolean) {
    if (!settings.enabled) { setReadOnlyDraft(next); return; }
    setSettings((value) => ({ ...value, readOnly: next }));
    const data = await post("set-read-only", { readOnly: next });
    if (!data) { setSettings((value) => ({ ...value, readOnly: !next })); return; }
    setMessage(next ? "已切换为只读模式，agent 只能读取资产。" : "已允许 agent 写入资产。");
  }

  async function reveal() {
    if (token) { setShowToken((value) => !value); return; }
    const data = await post("reveal");
    if (data?.token) setShowToken(true);
  }

  async function copyToken() {
    const value = await currentToken();
    if (value) await copyText(value, "令牌已复制");
  }

  async function rotate() {
    const data = await post("rotate");
    setConfirm("");
    if (!data) return;
    setShowToken(true);
    setMessage("令牌已重新生成，旧令牌立即失效，请同步更新已添加的 AI 客户端。");
  }

  async function disable() {
    const data = await post("disable");
    setConfirm("");
    if (!data) return;
    setMessage(data.settings?.envConfigured
      ? "已清除页面配置；.env.local 中的令牌仍然生效，如需完全停用请同时移除该变量。"
      : "MCP 已停用，已添加的 AI 客户端将无法再连接。");
  }

  async function copyConfig(kind: "http" | "stdio") {
    const value = await currentToken();
    if (!value) return;
    await copyText(clientConfig(kind, value, endpoint, scriptPath), kind === "http" ? "HTTP 配置已复制" : "stdio 配置已复制");
  }

  async function testConnection() {
    const value = await currentToken();
    if (!value) return;
    setTesting(true);
    setMessage("");
    try {
      const response = await fetch("/api/mcp", {
        method: "POST", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${value}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "seesum-connection-test", version: "1.0.0" } } })
      });
      const data = await response.json();
      setMessage(response.ok && data.result?.serverInfo?.name === "seesum" ? "连接成功，可以在 AI agent 中添加 MCP 配置" : data.error?.message || data.error || "连接失败，请检查 MCP 是否已开启");
    } catch { setMessage("连接失败或超时，请确认 SeeSum 正在运行后重试"); }
    finally { setTesting(false); }
  }

  const sourceText = settings.source === "ui"
    ? "令牌由设置页保存，修改后立即生效，不需要编辑 .env.local。"
    : settings.source === "env"
      ? "当前使用 .env.local 中的 SEESUM_MCP_TOKEN；在页面开启后会优先使用页面配置。"
      : "尚未设置访问令牌。开启后会自动生成随机令牌。";

  return <div className="settings-sections mcp-settings">
    <section className="card settings-section" aria-labelledby="mcp-status-title">
      <div className="settings-section-head"><div><h2 id="mcp-status-title">连接 AI agent</h2><p>在支持 MCP 的 AI 客户端中，通过对话录入、修改资产并保存图片处理结果。</p></div><span className={`pill${settings.enabled ? " green" : ""}`}>{settings.enabled ? (settings.readOnly ? "已启用 · 只读" : "已启用 · 可编辑") : "尚未启用"}</span></div>
      <div className="settings-row"><div className="settings-row-copy"><strong>服务地址</strong><code className="mcp-endpoint">{endpoint}</code></div><button className="btn secondary btn-compact" onClick={() => copyText(endpoint, "服务地址已复制")}>复制地址</button></div>

      {!settings.enabled ? <>
        <div className="settings-row">
          <div className="settings-row-copy"><strong>只读模式</strong><span>开启后 agent 只能读取资产、汇总和订阅，不能创建、修改、删除或上传图片。</span></div>
          <label className="seesum-switch"><input type="checkbox" checked={readOnlyDraft} onChange={(event) => toggleReadOnly(event.target.checked)} aria-label="开启时使用只读模式" /><span className="seesum-switch-slider" /></label>
        </div>
        <div className="mcp-enable">
          <p>开启后自动生成 64 位随机令牌，无需编辑配置文件或重启服务。令牌只用于 MCP 路由，不影响 SeeSum 页面。</p>
          <button className="btn" disabled={pending === "enable"} onClick={enable}>{pending === "enable" ? "正在开启…" : "开启 MCP"}</button>
        </div>
      </> : <>
        <div className="settings-row mcp-token-row">
          <div className="settings-row-copy">
            <strong>访问令牌</strong>
            <span>客户端配置中使用同一个令牌。</span>
            <code className={`mcp-token-value${showToken && token ? "" : " muted"}`}>{showToken && token ? token : settings.tokenPreview ?? "••••"}</code>
            <small>{sourceText}</small>
          </div>
          <div className="mcp-row-actions">
            <button className="btn secondary btn-compact" onClick={reveal} disabled={pending === "reveal"}>{showToken && token ? "隐藏" : "显示令牌"}</button>
            <button className="btn secondary btn-compact" onClick={copyToken} disabled={pending === "reveal"}>复制令牌</button>
            <button className="btn secondary btn-compact" onClick={() => setConfirm("rotate")}>重新生成</button>
          </div>
        </div>
        {confirm === "rotate" && <div className="mcp-confirm" role="group" aria-label="确认重新生成令牌">
          <p>重新生成后旧令牌立即失效，已经添加的 AI 客户端需要更新配置。</p>
          <div className="mcp-confirm-actions"><button className="btn btn-compact" disabled={pending === "rotate"} onClick={rotate}>{pending === "rotate" ? "正在生成…" : "确认重新生成"}</button><button className="btn secondary btn-compact" onClick={() => setConfirm("")}>取消</button></div>
        </div>}
        <div className="settings-row">
          <div className="settings-row-copy"><strong>只读模式</strong><span>开启后 agent 只能读取资产、汇总和订阅，不能创建、修改、删除或上传图片。</span></div>
          <label className="seesum-switch"><input type="checkbox" checked={settings.readOnly} disabled={pending === "set-read-only"} onChange={(event) => toggleReadOnly(event.target.checked)} aria-label="只读模式" /><span className="seesum-switch-slider" /></label>
        </div>
        <div className="settings-row">
          <div className="settings-row-copy"><strong>连接测试</strong><span>用当前令牌调用一次 MCP initialize，确认服务可用且客户端配置中的令牌正确。</span></div>
          <div className="mcp-row-actions"><button className="btn secondary btn-compact" onClick={testConnection} disabled={testing || pending !== ""}>{testing ? "测试中…" : "测试连接"}</button></div>
        </div>
        <div className="settings-row">
          <div className="settings-row-copy"><strong>停用 MCP</strong><span>{settings.envConfigured ? "清除页面配置；.env.local 中的令牌仍会继续生效。" : "立即断开所有已添加的 AI 客户端，之后再开启会生成新令牌。"}</span></div>
          <div className="mcp-row-actions"><button className="btn danger-ghost btn-compact" onClick={() => setConfirm("disable")}>停用</button></div>
        </div>
        {confirm === "disable" && <div className="mcp-confirm" role="group" aria-label="确认停用 MCP">
          <p>{settings.envConfigured ? "将清除设置页保存的令牌，但环境变量中的令牌仍会让 MCP 保持可用。" : "停用后所有 AI 客户端都会失去访问权限，重新开启会生成新令牌。"}</p>
          <div className="mcp-confirm-actions"><button className="btn btn-compact" disabled={pending === "disable"} onClick={disable}>{pending === "disable" ? "正在停用…" : "确认停用"}</button><button className="btn secondary btn-compact" onClick={() => setConfirm("")}>取消</button></div>
        </div>}
      </>}
      <p role="status" aria-live="polite" className="mcp-message">{message}</p>
    </section>

    <section className="card settings-section" aria-labelledby="mcp-config-title">
      <div className="settings-section-head"><div><h2 id="mcp-config-title">添加到 AI 客户端</h2><p>根据客户端支持的连接方式复制配置；字段格式以客户端要求为准。复制的配置会自动填入完整令牌。</p></div></div>
      <div className="mcp-setup">
        <div className="mcp-config-head"><h3>HTTP 连接</h3><button className="btn secondary btn-compact" disabled={!settings.enabled} onClick={() => copyConfig("http")}>复制 HTTP 配置</button></div><p>连接到当前运行中的 SeeSum，适用于支持 Streamable HTTP 与自定义请求头的客户端。</p><pre><code>{httpConfig}</code></pre>
        <div className="mcp-config-head"><h3>本地 stdio 连接</h3><button className="btn secondary btn-compact" disabled={!settings.enabled} onClick={() => copyConfig("stdio")}>复制 stdio 配置</button></div><p>与 SeeSum 运行在同一台电脑时使用，额外支持上传 agent 生成的本地图片。请确保客户端可以找到 Node.js。</p><pre><code>{stdioConfig}</code></pre>
      </div>
    </section>

    <section className="card settings-section" aria-labelledby="mcp-workflow-title">
      <div className="settings-section-head"><div><h2 id="mcp-workflow-title">通过对话管理资产</h2><p>识图和抠图由你接入的 AI agent 完成，SeeSum 保存记录与图片。</p></div></div>
      <div className="mcp-setup"><ul className="mcp-examples"><li>“根据这张订单截图创建资产，先给我核对名称、金额和购买日期。”</li><li>“把书房显示器的位置改为客厅，其他信息保持原样。”</li><li>“读取这件资产的原图，去掉背景，保留透明底并设为封面。”</li><li>“我今年在订阅上一共花了多少？哪些订阅快到期了？”</li></ul><p>修改会先生成预览，并检查资产是否已被其他操作改动。删除只移入回收站。agent 可以读取资产汇总与订阅账单；订阅写入和游戏管理仍需在对应页面完成。</p><p className="mcp-help">AI agent 需要具备相应的视觉或图片编辑能力。上传图片本身不会执行抠图；资产照片和收据会提供给你选择的 AI 服务处理。</p></div>
    </section>
  </div>;
}
