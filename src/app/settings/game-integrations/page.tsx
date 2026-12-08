import { Icon } from "@/components/icon";
import { GameIntegrationsManager } from "@/components/game-integrations-manager";
import { GameIntegrationConfigService } from "@/lib/game-metadata/integration-config-service";
import { getIntegrationCapabilities } from "@/lib/game-metadata/integration-capabilities";

export const dynamic = "force-dynamic";

export default async function GameIntegrationsSettingsPage() {
  const providers = await GameIntegrationConfigService.getProviderViews();

  // 顶部状态摘要按实际能力生成，避免把供应商整体状态与 Steam 的内置搜索混为一谈。
  const providerLabels: Record<string, string> = {
    steam: "Steam",
    rawg: "RAWG",
    igdb: "IGDB"
  };
  const capabilities = providers.flatMap((provider) =>
    getIntegrationCapabilities(provider).map((capability) => ({
      ...capability,
      provider: providerLabels[provider.provider] ?? provider.provider
    }))
  );
  const availableCapabilities = capabilities.filter((capability) => capability.status === "available");
  const pendingCapabilities = capabilities.filter((capability) => capability.status !== "available");
  const lastTested = providers
    .map((p) => p.lastTestedAt)
    .filter(Boolean)
    .sort((a, b) => (a! < b! ? 1 : -1))[0];

  return (
    <section aria-labelledby="settings-game-data-title">
      <div className="settings-detail-head">
        <div>
          <h2 id="settings-game-data-title">游戏数据源</h2>
          <p>管理 Steam、RAWG、IGDB 的本地 API 配置，用于游戏搜索、元数据候选、封面补全和可选的 Steam 个人游戏库导入。</p>
        </div>
      </div>

      {/* 顶部状态摘要 */}
      <div className="card" style={{ marginBottom: 16, padding: "14px 18px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", fontSize: 13 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "var(--forest)", display: "flex", alignItems: "center" }}>
              <Icon name="check-line" size="tag" />
            </span>
            <span style={{ color: "var(--muted)" }}>当前可用能力：</span>
            <strong>
              {availableCapabilities.length > 0
                ? availableCapabilities.map((capability) => capability.provider + " " + capability.label).join("、")
                : "无"}
            </strong>
          </div>
          {pendingCapabilities.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ color: "var(--muted)", display: "flex", alignItems: "center" }}>
                <Icon name="information-line" size="tag" />
              </span>
              <span style={{ color: "var(--muted)" }}>待配置或验证：</span>
              <strong>{pendingCapabilities.map((capability) => capability.provider + " " + capability.label).join("、")}</strong>
            </div>
          )}
          {lastTested && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ color: "var(--muted)", display: "flex", alignItems: "center" }}>
                <Icon name="time-line" size="tag" />
              </span>
              <span style={{ color: "var(--muted)" }}>最近测试：</span>
              <strong>{new Date(lastTested).toLocaleString("zh-CN")}</strong>
            </div>
          )}
        </div>
      </div>

      {/* 配置指南 */}
      <div className="card" style={{ marginBottom: 16, padding: 18 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 14, display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: "var(--forest)", display: "flex", alignItems: "center" }}>
            <Icon name="book-open-line" size="card" />
          </span>
          配置指南
        </h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, fontSize: 12, lineHeight: 1.6, color: "var(--muted)" }}>
          <div>
            <strong style={{ color: "var(--body-text)" }}>Steam</strong>
            <p style={{ margin: "4px 0 0" }}>
              <strong>内置搜索无需配置。</strong>如需导入 Steam 游戏库，去{" "}
              <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noopener noreferrer" style={{ color: "var(--forest)" }}>Steam 开发者页面</a>
              {" "}获取 Web API Key，再填入你的 SteamID64（可在{" "}
              <a href="https://steamid.io/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--forest)" }}>steamid.io</a>
              {" "}查询）。资料需允许公开游戏库；导入结果不包含游玩时长、支付金额或购买日期。
            </p>
          </div>
          <div>
            <strong style={{ color: "var(--body-text)" }}>RAWG</strong>
            <p style={{ margin: "4px 0 0" }}>
              在{" "}
              <a href="https://rawg.io/apidocs" target="_blank" rel="noopener noreferrer" style={{ color: "var(--forest)" }}>RAWG API 文档</a>
              {" "}中获取 API Key，可用于类型、平台、发售日期等候选数据。
            </p>
          </div>
          <div>
            <strong style={{ color: "var(--body-text)" }}>IGDB</strong>
            <p style={{ margin: "4px 0 0" }}>
              需要{" "}
              <a href="https://dev.twitch.tv/console" target="_blank" rel="noopener noreferrer" style={{ color: "var(--forest)" }}>Twitch 开发者控制台</a>
              {" "}注册应用，获取 Client ID 和 Client Secret（必须成对填写），再通过页面内的测试连接刷新 Token。
            </p>
          </div>
        </div>
      </div>

      <GameIntegrationsManager initialProviders={providers} />
    </section>
  );
}
