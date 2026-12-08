import { NextResponse } from "next/server";
import { GameMetadataService } from "@/lib/game-metadata/service";

/**
 * GET /api/games/providers/status
 * 返回各数据源的启用状态，用于前端展示"未配置"标签
 * 参见 PRD 6.16 错误处理与观测
 */
export async function GET() {
  try {
    const statuses = await GameMetadataService.getProviderStatuses();
    return NextResponse.json({ providers: statuses });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
