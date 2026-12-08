import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authorizeMcpRequest } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = authorizeMcpRequest(request);
  if (denied) return denied;
  const server = createMcpServer({ readOnly: process.env.SEESUM_MCP_READ_ONLY === "true" });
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

function unsupported(request: Request) {
  return authorizeMcpRequest(request) ?? Response.json({ error: "本服务使用无状态 Streamable HTTP，请使用 POST" }, { status: 405, headers: { Allow: "POST" } });
}
export const GET = unsupported;
export const DELETE = unsupported;
