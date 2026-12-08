import { createHash, timingSafeEqual } from "node:crypto";

export type McpEnvironment = Record<string, string | undefined>;

export function mcpEnabled(env: McpEnvironment = process.env) {
  return (env.SEESUM_MCP_TOKEN?.trim().length ?? 0) >= 32;
}

export function authorizeMcpRequest(request: Request, env: McpEnvironment = process.env): Response | null {
  if (!mcpEnabled(env)) return Response.json({ error: "MCP 未启用，请配置至少 32 字符的 SEESUM_MCP_TOKEN" }, { status: 503 });
  const target = new URL(request.url);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname);
  const allowed = (env.SEESUM_MCP_ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
  if (!loopback && !allowed.includes(target.origin)) return Response.json({ error: "MCP 服务地址未列入允许列表" }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== target.origin && !allowed.includes(origin)) return Response.json({ error: "Origin 不被允许" }, { status: 403 });
  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(provided), digest(env.SEESUM_MCP_TOKEN!.trim()))) {
    return Response.json({ error: "MCP 访问令牌无效" }, { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="SeeSum MCP"' } });
  }
  return null;
}
