import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authorizeMcpRequest } from "@/lib/mcp/auth";
import { resolveMcpConfig } from "@/lib/mcp/config";
import { createMcpServer } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const config = await resolveMcpConfig();
  const denied = authorizeMcpRequest(request, config);
  if (denied) return denied;
  const server = createMcpServer({ readOnly: config.readOnly });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 16 * 1024 * 1024 });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    // JSON mode finishes each response before returning. No state is shared across callers.
    return response;
  } finally {
    await server.close();
  }
}

async function unsupported(request: Request) {
  const config = await resolveMcpConfig();
  return authorizeMcpRequest(request, config) ?? Response.json({ error: "本服务使用无状态 Streamable HTTP，请使用 POST" }, { status: 405, headers: { Allow: "POST" } });
}
export const GET = unsupported;
export const DELETE = unsupported;
