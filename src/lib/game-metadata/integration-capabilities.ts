import type { IntegrationFieldKey, IntegrationProviderView } from "./integration-config-service";

export type IntegrationCapabilityStatus =
  | "available"
  | "partial"
  | "unconfigured"
  | "untested"
  | "invalid"
  | "failed";

export type IntegrationCapability = {
  key: string;
  label: string;
  status: IntegrationCapabilityStatus;
  detail: string;
};

function isConfigured(view: IntegrationProviderView, key: IntegrationFieldKey) {
  return view.fields.some((field) => field.key === key && field.configured);
}

function checkedCapability(view: IntegrationProviderView, label: string, key: string): IntegrationCapability {
  if (view.status === "ok") {
    return { key, label, status: "available", detail: "连接测试通过" };
  }
  if (view.status === "invalid") {
    return { key, label, status: "invalid", detail: view.lastErrorMessage ?? "认证失败，请检查配置" };
  }
  if (view.status === "failed") {
    return { key, label, status: "failed", detail: view.lastErrorMessage ?? "测试失败，请稍后重试" };
  }
  if (view.status === "missing") {
    return { key, label, status: "unconfigured", detail: view.lastErrorMessage ?? "尚未配置所需字段" };
  }
  return { key, label, status: "untested", detail: "已配置，尚未测试连接" };
}

function steamOwnedImportCapability(view: IntegrationProviderView): IntegrationCapability {
  const hasKey = isConfigured(view, "steamWebApiKey");
  const hasSteamId = isConfigured(view, "steamId64");

  if (!hasKey && !hasSteamId) {
    return {
      key: "steam-owned-import",
      label: "个人游戏库导入",
      status: "unconfigured",
      detail: "需要 Web API Key 和默认 SteamID64"
    };
  }
  if (!hasKey) {
    return {
      key: "steam-owned-import",
      label: "个人游戏库导入",
      status: "partial",
      detail: "还需要 Web API Key；导入时也可临时提供"
    };
  }
  if (!hasSteamId) {
    return {
      key: "steam-owned-import",
      label: "个人游戏库导入",
      status: "partial",
      detail: "还需要默认 SteamID64；导入时也可手动填写"
    };
  }

  return checkedCapability(view, "个人游戏库导入", "steam-owned-import");
}

/**
 * 将供应商整体状态拆成实际可执行的能力，供设置页摘要和供应商卡片共用。
 * Steam 商店搜索是无配置能力，个人库导入则必须同时具备 Key 与 SteamID64。
 */
export function getIntegrationCapabilities(view: IntegrationProviderView): IntegrationCapability[] {
  switch (view.provider) {
    case "steam":
      return [
        {
          key: "steam-store-search",
          label: "商店搜索",
          status: "available",
          detail: "内置可用，无需 API Key"
        },
        steamOwnedImportCapability(view)
      ];
    case "rawg":
      return [checkedCapability(view, "游戏搜索与元数据", "rawg-search")];
    case "igdb":
      return [checkedCapability(view, "游戏搜索与元数据", "igdb-search")];
  }
}

export function integrationCapabilityStatusLabel(status: IntegrationCapabilityStatus) {
  switch (status) {
    case "available":
      return { label: "可用", className: "pill green" };
    case "partial":
      return { label: "待补配置", className: "pill gray" };
    case "invalid":
      return { label: "认证失败", className: "pill red" };
    case "failed":
      return { label: "测试失败", className: "pill red" };
    case "untested":
      return { label: "待测试", className: "pill gray" };
    case "unconfigured":
    default:
      return { label: "未配置", className: "pill gray" };
  }
}
