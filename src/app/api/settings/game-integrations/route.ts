import { NextResponse } from "next/server";
import { GameIntegrationConfigService } from "@/lib/game-metadata/integration-config-service";

/**
 * GET /api/settings/game-integrations
 * 返回三个数据源的脱敏配置、状态、最后测试结果
 * 参见 PRD 6.14.6
 *
 * 不返回明文密钥，只返回掩码预览
 */
export async function GET() {
  try {
    const providers = await GameIntegrationConfigService.getProviderViews();
    return NextResponse.json({ providers });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
