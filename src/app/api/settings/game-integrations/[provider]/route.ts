import { NextResponse } from "next/server";
import { GameIntegrationConfigService, type IntegrationFieldKey, type IntegrationProvider } from "@/lib/game-metadata/integration-config-service";
import { IntegrationTestService } from "@/lib/game-metadata/integration-test-service";

/**
 * /api/settings/game-integrations/[provider]
 * 参见 PRD 6.14.6
 *
 * PUT    保存 provider 配置（只保存非空字段；空字符串表示清除该字段）
 * DELETE 清除 provider 的全部 UI 配置（不删除 .env.local）
 * POST   测试连接
 */

const VALID_PROVIDERS: IntegrationProvider[] = ["steam", "rawg", "igdb"];

function isValidProvider(p: string): p is IntegrationProvider {
  return VALID_PROVIDERS.includes(p as IntegrationProvider);
}

const FIELD_VALIDATORS: Record<IntegrationProvider, (key: string) => key is IntegrationFieldKey> = {
  steam: (k): k is IntegrationFieldKey => k === "steamWebApiKey" || k === "steamId64",
  rawg: (k): k is IntegrationFieldKey => k === "rawgApiKey",
  igdb: (k): k is IntegrationFieldKey => k === "igdbClientId" || k === "igdbClientSecret"
};

export async function PUT(request: Request, context: { params: Promise<{ provider: string }> }) {
  try {
    const { provider: providerRaw } = await context.params;
    if (!isValidProvider(providerRaw)) {
      return NextResponse.json({ error: "未知数据源" }, { status: 400 });
    }
    const provider = providerRaw;

    const body = await request.json().catch(() => ({}));
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "请求体格式错误" }, { status: 400 });
    }

    const isValidField = FIELD_VALIDATORS[provider];
    const input: Partial<Record<IntegrationFieldKey, string>> = {};

    for (const [key, value] of Object.entries(body)) {
      if (!isValidField(key)) continue;
      if (typeof value !== "string") continue;
      // SteamID64 校验：允许为空或 17 位左右数字
      if (key === "steamId64" && value.trim()) {
        const trimmed = value.trim();
        if (!/^\d{15,20}$/.test(trimmed)) {
          return NextResponse.json(
            { error: "SteamID64 应为 15-20 位数字字符串" },
            { status: 400 }
          );
        }
      }
      input[key] = value;
    }

    // IGDB 成对校验：如果只填一项，仍允许保存但不视为启用
    // 实际启用状态由 computeEnabled 判断
    await GameIntegrationConfigService.saveProvider(provider, input);

    const providers = await GameIntegrationConfigService.getProviderViews();
    const updated = providers.find((p) => p.provider === provider);
    return NextResponse.json({ ok: true, provider: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ provider: string }> }) {
  try {
    const { provider: providerRaw } = await context.params;
    if (!isValidProvider(providerRaw)) {
      return NextResponse.json({ error: "未知数据源" }, { status: 400 });
    }
    const provider = providerRaw;

    await GameIntegrationConfigService.clearProvider(provider);

    const providers = await GameIntegrationConfigService.getProviderViews();
    const updated = providers.find((p) => p.provider === provider);
    return NextResponse.json({ ok: true, provider: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}

export async function POST(_request: Request, context: { params: Promise<{ provider: string }> }) {
  try {
    const { provider: providerRaw } = await context.params;
    if (!isValidProvider(providerRaw)) {
      return NextResponse.json({ error: "未知数据源" }, { status: 400 });
    }
    const provider = providerRaw;

    const result = await IntegrationTestService.test(provider);

    const providers = await GameIntegrationConfigService.getProviderViews();
    const updated = providers.find((p) => p.provider === provider);

    return NextResponse.json({
      ok: result.ok,
      status: result.status,
      errorType: result.errorType ?? null,
      errorMessage: result.errorMessage ?? null,
      provider: updated
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
