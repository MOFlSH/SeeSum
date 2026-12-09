import { z } from "zod";
import {
  disableMcp,
  enableMcp,
  getMcpSettingsView,
  McpConfigError,
  revealMcpToken,
  rotateMcpToken,
  setMcpReadOnly
} from "@/lib/mcp/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enable"), readOnly: z.boolean().optional() }),
  z.object({ action: z.literal("rotate") }),
  z.object({ action: z.literal("disable") }),
  z.object({ action: z.literal("set-read-only"), readOnly: z.boolean() }),
  z.object({ action: z.literal("reveal") })
]);

const noStore = { "Cache-Control": "no-store" };

/** 设置页首屏/操作后读取 MCP 状态；不返回明文令牌。 */
export async function GET() {
  try {
    return Response.json({ settings: await getMcpSettingsView() }, { headers: noStore });
  } catch (error) {
    console.error("[mcp] Failed to read settings", error);
    return Response.json({ error: "读取 MCP 配置失败" }, { status: 500, headers: noStore });
  }
}

/**
 * 开启、停用、轮换令牌与切换只读模式。
 * `reveal` 仅在用户明确点击“显示令牌/复制配置”时返回明文。
 */
export async function POST(request: Request) {
  let input: z.infer<typeof actionSchema>;
  try {
    input = actionSchema.parse(await request.json());
  } catch (error) {
    const message = error instanceof z.ZodError ? "请求格式错误" : "请求体必须是 JSON";
    return Response.json({ error: message }, { status: 400, headers: noStore });
  }

  try {
    switch (input.action) {
      case "enable": {
        const { token } = await enableMcp({ readOnly: input.readOnly });
        return Response.json({ settings: await getMcpSettingsView(), token }, { headers: noStore });
      }
      case "rotate": {
        const token = await rotateMcpToken();
        return Response.json({ settings: await getMcpSettingsView(), token }, { headers: noStore });
      }
      case "disable":
        await disableMcp();
        return Response.json({ settings: await getMcpSettingsView() }, { headers: noStore });
      case "set-read-only":
        await setMcpReadOnly(input.readOnly);
        return Response.json({ settings: await getMcpSettingsView() }, { headers: noStore });
      case "reveal": {
        const token = await revealMcpToken();
        if (!token) return Response.json({ error: "MCP 尚未开启" }, { status: 409, headers: noStore });
        return Response.json({ token }, { headers: noStore });
      }
    }
    return Response.json({ error: "未知操作" }, { status: 400, headers: noStore });
  } catch (error) {
    if (error instanceof McpConfigError) return Response.json({ error: error.message }, { status: 409, headers: noStore });
    console.error("[mcp] Failed to update settings", error);
    return Response.json({ error: "更新 MCP 配置失败" }, { status: 500, headers: noStore });
  }
}
