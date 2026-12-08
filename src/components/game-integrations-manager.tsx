"use client";

import { useState, useEffect } from "react";
import { Icon } from "@/components/icon";
import type {
  IntegrationProvider,
  IntegrationProviderView,
  IntegrationFieldKey
} from "@/lib/game-metadata/integration-config-service";
import {
  getIntegrationCapabilities,
  integrationCapabilityStatusLabel
} from "@/lib/game-metadata/integration-capabilities";

type Props = {
  initialProviders: IntegrationProviderView[];
};

const PROVIDER_LABEL: Record<IntegrationProvider, string> = {
  steam: "Steam",
  rawg: "RAWG",
  igdb: "IGDB"
};

const PROVIDER_DESCRIPTION: Record<IntegrationProvider, string> = {
  steam: "Steam Store 搜索内置可用；配置 Web API Key 和 SteamID64 后可导入公开的个人游戏库。",
  rawg: "多平台游戏搜索，提供封面、类型、平台、发售日期等候选数据。",
  igdb: "多平台游戏元数据候选，需要 Twitch Developer 账号申请 Client ID / Secret。"
};

const FIELD_LABEL: Record<IntegrationFieldKey, string> = {
  steamWebApiKey: "Steam Web API Key",
  steamId64: "默认 SteamID64",
  rawgApiKey: "RAWG API Key",
  igdbClientId: "Twitch Client ID",
  igdbClientSecret: "Twitch Client Secret",
  igdbAccessToken: "Access Token"
};

const FIELD_PLACEHOLDER: Record<IntegrationFieldKey, string> = {
  steamWebApiKey: "留空表示不修改；新填入请粘贴 Steam Web API Key",
  steamId64: "例如 76561198000000000",
  rawgApiKey: "留空表示不修改；新填入请粘贴 RAWG API Key",
  igdbClientId: "留空表示不修改；新填入请粘贴 Twitch Client ID",
  igdbClientSecret: "留空表示不修改；新填入请粘贴 Twitch Client Secret",
  igdbAccessToken: ""
};

const FIELD_DOC_URL: Record<IntegrationFieldKey, string> = {
  steamWebApiKey: "https://steamcommunity.com/dev/apikey",
  steamId64: "https://steamid.io/",
  rawgApiKey: "https://rawg.io/apidocs",
  igdbClientId: "https://dev.twitch.tv/console",
  igdbClientSecret: "https://dev.twitch.tv/console",
  igdbAccessToken: ""
};

const FIELD_HINT: Record<IntegrationFieldKey, string> = {
  steamWebApiKey: "在 Steam 开发者页面注册后获取，用于导入公开的 Steam 个人游戏库；导入不会带入游玩时长、支付金额或购买日期。",
  steamId64: "打开 Steam 客户端 → 个人资料 → 页面 URL 末尾的数字，或使用 steamid.io 查询。",
  rawgApiKey: "免费注册 RAWG 开发者账号即可获取，用于游戏搜索和元数据补全。",
  igdbClientId: "在 Twitch 开发者控制台创建应用后获取，配合 Client Secret 使用。",
  igdbClientSecret: "与 Client ID 成对使用，两个都填了才会启用 IGDB 搜索。",
  igdbAccessToken: ""
};

const PROVIDER_HOW_TO: Record<IntegrationProvider, string> = {
  steam: "内置商店搜索无需任何配置。如果还希望导入 Steam 个人游戏库：去 Steam 开发者页面获取 Web API Key，再填入你的 SteamID64（可在 steamid.io 查询）。Steam 资料需要允许公开游戏库；导入结果不包含游玩时长、支付金额和购买日期。",
  rawg: "免费注册 RAWG 开发者账号，在 API 文档页面获取 API Key 后填入即可。RAWG 可补全类型、平台、发售日期等候选数据。",
  igdb: "需要 Twitch 开发者账号：在 dev.twitch.tv/console 创建应用，获取 Client ID 和 Client Secret，两者必须成对填写。首次配置后建议点击「测试连接」验证。"
};

function statusBadge(status: IntegrationProviderView["status"]): { label: string; className: string } {
  switch (status) {
    case "ok":
      return { label: "测试通过", className: "pill green" };
    case "missing":
      return { label: "未配置", className: "pill gray" };
    case "invalid":
      return { label: "Key 无效", className: "pill red" };
    case "failed":
      return { label: "测试失败", className: "pill red" };
    case "untested":
    default:
      return { label: "未测试", className: "pill gray" };
  }
}

function sourceLabel(source: IntegrationProviderView["source"]): string {
  switch (source) {
    case "ui":
      return "本地配置";
    case "env":
      return "环境变量";
    case "mixed":
      return "本地 + 环境变量";
    case "none":
    default:
      return "未配置";
  }
}

export function GameIntegrationsManager({ initialProviders }: Props) {
  const [providers, setProviders] = useState<IntegrationProviderView[]>(initialProviders);
  const [editingProvider, setEditingProvider] = useState<IntegrationProvider | null>(null);
  const [fieldValues, setFieldValues] = useState<Partial<Record<IntegrationFieldKey, string>>>({});
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<IntegrationProvider | null>(null);
  const [confirmingClear, setConfirmingClear] = useState<IntegrationProvider | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);
  const [refreshingToken, setRefreshingToken] = useState(false);
  const [showTips, setShowTips] = useState<Partial<Record<IntegrationProvider, boolean>>>({});

  // 自动消失的 toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function startEdit(provider: IntegrationProvider) {
    const view = providers.find((p) => p.provider === provider);
    if (!view) return;
    const initial: Partial<Record<IntegrationFieldKey, string>> = {};
    for (const field of view.fields) {
      // 如果字段来自环境变量，预填空（不允许编辑环境变量值）
      // 如果字段来自 UI，预填空（用户输入新值才修改，留空表示不修改）
      initial[field.key] = "";
    }
    setFieldValues(initial);
    setShowSecrets({});
    setEditingProvider(provider);
  }

  function cancelEdit() {
    setEditingProvider(null);
    setFieldValues({});
    setShowSecrets({});
  }

  async function refreshProviders() {
    try {
      const res = await fetch("/api/settings/game-integrations");
      if (!res.ok) return;
      const data = await res.json();
      if (data?.providers) setProviders(data.providers);
    } catch {
      // 静默失败
    }
  }

  async function handleSave() {
    if (!editingProvider) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/settings/game-integrations/${editingProvider}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fieldValues)
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error ?? "保存失败");
      }
      if (data?.provider) {
        setProviders((prev) => prev.map((p) => (p.provider === data.provider.provider ? data.provider : p)));
      }
      setEditingProvider(null);
      setFieldValues({});
      setShowSecrets({});
      setToast({ type: "success", message: `${PROVIDER_LABEL[editingProvider]} 配置已保存` });
    } catch (e) {
      setToast({ type: "error", message: e instanceof Error ? e.message : "保存失败" });
    } finally {
      setSaving(false);
    }
  }

  async function handleTest(provider: IntegrationProvider) {
    setTesting(provider);
    try {
      const res = await fetch(`/api/settings/game-integrations/${provider}`, {
        method: "POST"
      });
      const data = await res.json().catch(() => null);
      if (data?.provider) {
        setProviders((prev) => prev.map((p) => (p.provider === data.provider.provider ? data.provider : p)));
      }
      if (data?.ok) {
        setToast({ type: "success", message: `${PROVIDER_LABEL[provider]} 连接测试通过` });
      } else {
        setToast({
          type: "error",
          message: `${PROVIDER_LABEL[provider]} 测试失败：${data?.errorMessage ?? "未知错误"}`
        });
      }
    } catch (e) {
      setToast({ type: "error", message: e instanceof Error ? e.message : "测试失败" });
    } finally {
      setTesting(null);
    }
  }

  async function handleClear(provider: IntegrationProvider) {
    setConfirmingClear(null);
    try {
      const res = await fetch(`/api/settings/game-integrations/${provider}`, {
        method: "DELETE"
      });
      const data = await res.json().catch(() => null);
      if (data?.provider) {
        setProviders((prev) => prev.map((p) => (p.provider === data.provider.provider ? data.provider : p)));
      }
      setToast({ type: "info", message: `${PROVIDER_LABEL[provider]} 本地配置已清除，回落到环境变量` });
    } catch (e) {
      setToast({ type: "error", message: e instanceof Error ? e.message : "清除失败" });
    }
  }

  async function handleRefreshIgdbToken() {
    setRefreshingToken(true);
    try {
      const res = await fetch("/api/settings/game-integrations/igdb/refresh-token", {
        method: "POST"
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error ?? "刷新失败");
      }
      await refreshProviders();
      const expiresAt = data?.expiresAt ? new Date(data.expiresAt).toLocaleString("zh-CN") : "";
      setToast({
        type: "success",
        message: `IGDB Token 已刷新${expiresAt ? `，有效期至 ${expiresAt}` : ""}`
      });
    } catch (e) {
      setToast({ type: "error", message: e instanceof Error ? e.message : "刷新失败" });
    } finally {
      setRefreshingToken(false);
    }
  }

  return (
    <>
      {/* Toast */}
      {toast && (
        <div
          className={`toast toast-${toast.type}`}
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            zIndex: 1000,
            padding: "12px 16px",
            borderRadius: 10,
            background: "var(--surface-raised)",
            border: "1px solid var(--line)",
            boxShadow: "var(--shadow)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            maxWidth: 360
          }}
        >
          <Icon
            name={toast.type === "success" ? "check-line" : toast.type === "error" ? "error-warning-line" : "information-line"}
            size="card"
          />
          <span>{toast.message}</span>
        </div>
      )}

      <div className="grid cols-1" style={{ gap: 16 }}>
        {providers.map((provider) => (
          <ProviderCard
            key={provider.provider}
            view={provider}
            editing={editingProvider === provider.provider}
            fieldValues={fieldValues}
            showSecrets={showSecrets}
            saving={saving}
            testing={testing === provider.provider}
            refreshingToken={refreshingToken}
            confirmingClear={confirmingClear === provider.provider}
            showTips={showTips[provider.provider] ?? false}
            onStartEdit={() => startEdit(provider.provider)}
            onCancelEdit={cancelEdit}
            onSave={handleSave}
            onTest={() => handleTest(provider.provider)}
            onClear={() => setConfirmingClear(provider.provider)}
            onConfirmClear={() => handleClear(provider.provider)}
            onCancelClear={() => setConfirmingClear(null)}
            onRefreshToken={handleRefreshIgdbToken}
            onToggleTips={() => setShowTips((prev) => ({ ...prev, [provider.provider]: !prev[provider.provider] }))}
            onFieldValueChange={(key, value) =>
              setFieldValues((prev) => ({ ...prev, [key]: value }))
            }
            onToggleSecret={(key) =>
              setShowSecrets((prev) => ({ ...prev, [key]: !prev[key] }))
            }
          />
        ))}
      </div>

      {/* 本地优先说明 */}
      <div className="card" style={{ marginTop: 16, padding: 16 }}>
        <h3 style={{ fontSize: 13, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: "var(--forest)", display: "flex", alignItems: "center" }}>
            <Icon name="shield-check-line" size="card" />
          </span>
          本地优先说明
        </h3>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--muted)", lineHeight: 1.7 }}>
          <li>这些 API Key 只保存在用户本机，SeeSum 不提供云端代理，也不收集外部 API Key。</li>
          <li>密钥使用 AES-GCM 加密存储，密钥来源优先级：SEESUM_SECRET_KEY 环境变量 → 本地 data/seesum-secret.key 文件。</li>
          <li>UI 配置优先于环境变量；清除 UI 配置后自动回落到 .env.local。</li>
          <li>删除配置后，后续搜索自动降级到仍可用的数据源和手动录入。</li>
          <li>导出 JSON 备份默认不包含任何 API Key、Client Secret 或 Access Token。</li>
        </ul>
      </div>
    </>
  );
}

// ============ 单个数据源卡片 ============
function ProviderCard({
  view,
  editing,
  fieldValues,
  showSecrets,
  saving,
  testing,
  refreshingToken,
  confirmingClear,
  showTips,
  onStartEdit,
  onCancelEdit,
  onSave,
  onTest,
  onClear,
  onConfirmClear,
  onCancelClear,
  onRefreshToken,
  onToggleTips,
  onFieldValueChange,
  onToggleSecret
}: {
  view: IntegrationProviderView;
  editing: boolean;
  fieldValues: Partial<Record<IntegrationFieldKey, string>>;
  showSecrets: Record<string, boolean>;
  saving: boolean;
  testing: boolean;
  refreshingToken: boolean;
  confirmingClear: boolean;
  showTips: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSave: () => void;
  onTest: () => void;
  onClear: () => void;
  onConfirmClear: () => void;
  onCancelClear: () => void;
  onRefreshToken: () => void;
  onToggleTips: () => void;
  onFieldValueChange: (key: IntegrationFieldKey, value: string) => void;
  onToggleSecret: (key: string) => void;
}) {
  const badge = statusBadge(view.status);
  const isIgdb = view.provider === "igdb";
  const isSteam = view.provider === "steam";

  return (
    <div className="card" style={{ padding: 18 }}>
      {/* 卡片头部 */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{PROVIDER_LABEL[view.provider]}</h2>
            <span className={badge.className} style={{ fontSize: 11 }}>{badge.label}</span>
            {view.source !== "none" && (
              <span className="pill gray" style={{ fontSize: 11 }}>来自{sourceLabel(view.source)}</span>
            )}
            {view.enabled && view.provider !== "steam" && (
              <span className="pill green" style={{ fontSize: 11 }}>已启用</span>
            )}
          </div>
          <p style={{ fontSize: 12, color: "var(--muted)", margin: 0, lineHeight: 1.6 }}>
            {PROVIDER_DESCRIPTION[view.provider]}
          </p>
        </div>
      </div>

      {/* Steam Store 内置说明 */}
      {isSteam && (
        <div style={{ marginBottom: 12, padding: "8px 12px", background: "var(--surface-muted)", borderRadius: 8, fontSize: 12, color: "var(--muted)" }}>
          <span style={{ color: "var(--forest)", marginRight: 4, display: "inline-flex", verticalAlign: "middle" }}>
            <Icon name="check-line" size="tag" />
          </span>
          Steam Store 搜索：可用，无需配置 API Key。个人游戏库导入需要 Web API Key 和 SteamID64，且资料需要允许公开游戏库；导入结果不包含游玩时长、支付金额或购买日期。
        </div>
      )}

      <div className="integration-capability-grid" aria-label="实际可用能力">
        {getIntegrationCapabilities(view).map((capability) => {
          const status = integrationCapabilityStatusLabel(capability.status);
          return (
            <div className="integration-capability-item" key={capability.key}>
              <div>
                <strong>{capability.label}</strong>
                <span>{capability.detail}</span>
              </div>
              <span className={status.className}>{status.label}</span>
            </div>
          );
        })}
      </div>

      {/* 如何获取 */}
      {!view.configured && !editing && (
        <div style={{ marginBottom: 12 }}>
          <button
            type="button"
            onClick={onToggleTips}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: 12,
              color: "var(--forest)",
              padding: "2px 0"
            }}
          >
            <Icon name={showTips ? "arrow-up-s-line" : "arrow-down-s-line"} size="tag" />
            如何获取
          </button>
          {showTips && (
            <div style={{
              marginTop: 8,
              padding: "10px 14px",
              background: "var(--surface-muted)",
              borderRadius: 8,
              fontSize: 12,
              color: "var(--muted)",
              lineHeight: 1.7
            }}>
              {PROVIDER_HOW_TO[view.provider]}
            </div>
          )}
        </div>
      )}

      {/* 最后测试结果 */}
      {view.lastTestedAt && (
        <div style={{ marginBottom: 12, fontSize: 12, color: "var(--muted)" }}>
          <span>最后测试：{new Date(view.lastTestedAt).toLocaleString("zh-CN")}</span>
          {view.lastErrorMessage && (
            <span style={{ marginLeft: 8, color: view.status === "ok" ? "var(--forest)" : "var(--danger)" }}>
              · {view.lastErrorMessage}
              {view.lastErrorType === "UNAUTHORIZED" && "；请核对 Key 并重新测试"}
              {view.lastErrorType === "CONFIG_MISSING" && "；请先补齐所需字段"}
              {view.lastErrorType === "NETWORK_TIMEOUT" && "；请检查网络后重试"}
              {view.lastErrorType === "RATE_LIMITED" && "；请稍后重试"}
            </span>
          )}
        </div>
      )}

      {/* IGDB Token 状态 */}
      {isIgdb && view.tokenExpiresAt && (
        <div style={{ marginBottom: 12, fontSize: 12, color: "var(--muted)" }}>
          <span>Token 有效期至：{new Date(view.tokenExpiresAt).toLocaleString("zh-CN")}</span>
          {new Date(view.tokenExpiresAt) <= new Date(Date.now() + 60 * 60 * 1000) && (
            <span style={{ marginLeft: 8, color: "var(--warning, #b8860b)" }}>· 即将过期</span>
          )}
        </div>
      )}

      {/* 字段展示（非编辑态） */}
      {!editing && (
        <div style={{ marginBottom: 12 }}>
          {view.fields.map((field) => (
            <div
              key={field.key}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 0",
                borderBottom: "1px solid var(--line)"
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 2 }}>{FIELD_LABEL[field.key]}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {field.configured ? (
                    <code style={{ background: "var(--surface-muted)", padding: "1px 6px", borderRadius: 4, fontSize: 11 }}>
                      {field.preview ?? "••••"}
                    </code>
                  ) : (
                    <span style={{ color: "var(--weak)" }}>未配置</span>
                  )}
                  {field.source === "env" && (
                    <span style={{ marginLeft: 6, fontSize: 11 }}>（来自环境变量，不可编辑）</span>
                  )}
                </div>
              </div>
              {FIELD_DOC_URL[field.key] && (
                <a
                  href={FIELD_DOC_URL[field.key]}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "var(--muted)", fontSize: 11, textDecoration: "none" }}
                  title="查看文档"
                >
                  <Icon name="external-link-line" size="tag" />
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 编辑表单 */}
      {editing && (
        <div style={{ marginBottom: 12 }}>
          {view.fields.map((field) => {
            const isSecret = field.key !== "steamId64";
            const shouldShow = showSecrets[field.key];
            const isFromEnv = field.source === "env" && field.configured;
            return (
              <div key={field.key} style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 500, marginBottom: 4, display: "block" }}>
                  {FIELD_LABEL[field.key]}
                  {field.configured && (
                    <span style={{ marginLeft: 6, fontSize: 11, color: "var(--muted)" }}>
                      当前：{field.preview ?? "••••"}
                    </span>
                  )}
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    className="input"
                    type={isSecret && !shouldShow ? "password" : "text"}
                    value={fieldValues[field.key] ?? ""}
                    onChange={(e) => onFieldValueChange(field.key, e.target.value)}
                    placeholder={isFromEnv ? "环境变量已配置，留空保持不变" : FIELD_PLACEHOLDER[field.key]}
                    disabled={isFromEnv}
                    style={isFromEnv ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
                    autoComplete="off"
                  />
                  {isSecret && !isFromEnv && (
                    <button
                      type="button"
                      onClick={() => onToggleSecret(field.key)}
                      style={{
                        position: "absolute",
                        right: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "var(--muted)",
                        padding: 4
                      }}
                      title={shouldShow ? "隐藏" : "显示"}
                    >
                      <Icon name={shouldShow ? "eye-off-line" : "eye-line"} size="tag" />
                    </button>
                  )}
                </div>
                {FIELD_HINT[field.key] && (
                  <div style={{ fontSize: 11, color: "var(--weak)", marginTop: 4, lineHeight: 1.5 }}>
                    {FIELD_HINT[field.key]}
                  </div>
                )}
                {field.key === "steamId64" && (
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                    SteamID64 可在{" "}
                    <a href="https://steamid.io/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--forest)" }}>
                      steamid.io
                    </a>{" "}
                    查询，通常为 17 位数字。
                  </div>
                )}
                {field.key === "igdbClientSecret" && (
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                    Client ID 和 Client Secret 必须成对填写，否则不会启用。
                  </div>
                )}
              </div>
            );
          })}

          {/* 编辑态操作按钮 */}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button className="btn" onClick={onSave} disabled={saving}>
              {saving ? (
                <>
                  <Icon name="loader-4-line" className="seesum-spinner" />
                  保存中
                </>
              ) : (
                <>
                  <Icon name="save-line" />
                  保存
                </>
              )}
            </button>
            <button className="btn secondary" onClick={onCancelEdit} disabled={saving}>
              取消
            </button>
          </div>
        </div>
      )}

      {/* 清除确认 */}
      {confirmingClear && (
        <div
          style={{
            marginBottom: 12,
            padding: 12,
            background: "color-mix(in srgb, var(--danger, #dc2626) 8%, var(--surface))",
            border: "1px solid color-mix(in srgb, var(--danger, #dc2626) 25%, var(--line))",
            borderRadius: 8
          }}
        >
          <div style={{ fontSize: 13, marginBottom: 8 }}>
            确定清除 {PROVIDER_LABEL[view.provider]} 的本地配置吗？清除后将自动回落到环境变量配置。
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn danger" onClick={onConfirmClear}>
              确认清除
            </button>
            <button className="btn secondary" onClick={onCancelClear}>
              取消
            </button>
          </div>
        </div>
      )}

      {/* 卡片底部操作 */}
      {!editing && !confirmingClear && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn secondary" onClick={onStartEdit}>
            <Icon name="pencil" size="card" />
            {view.configured ? "修改配置" : "配置"}
          </button>
          <button className="btn secondary" onClick={onTest} disabled={testing || (view.provider !== "steam" && !view.configured)}>
            {testing ? (
              <>
                <Icon name="loader-4-line" className="seesum-spinner" />
                测试中
              </>
            ) : (
              <>
                <Icon name="pulse-line" size="card" />
                测试连接
              </>
            )}
          </button>
          {isIgdb && view.configured && (
            <button className="btn secondary" onClick={onRefreshToken} disabled={refreshingToken}>
              {refreshingToken ? (
                <>
                  <Icon name="loader-4-line" className="seesum-spinner" />
                  刷新中
                </>
              ) : (
                <>
                  <Icon name="refresh-line" size="card" />
                  刷新 Token
                </>
              )}
            </button>
          )}
          {view.source === "ui" && (
            <button className="btn secondary danger" onClick={onClear}>
              <Icon name="delete-bin-6-line" size="card" />
              清除本地配置
            </button>
          )}
        </div>
      )}
    </div>
  );
}
