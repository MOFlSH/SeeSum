// Local stdio bridge. Keep stdout exclusively for JSON-RPC.
import { open } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, ListResourcesRequestSchema, ReadResourceRequestSchema, ListPromptsRequestSchema, GetPromptRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const localUpload = z.object({
  assetId: z.string().regex(/^[A-Za-z0-9_-]+$/),
  filePath: z.string().min(1).describe("用户提供的照片或 agent 生成的图片的绝对路径"),
  expectedUpdatedAt: z.string().datetime(),
  setAsCover: z.boolean().default(false)
}).strict();

async function main() {
  const token = process.env.SEESUM_MCP_TOKEN?.trim();
  if (!token || token.length < 32) throw new Error("请通过 MCP 客户端 env 配置至少 32 字符的 SEESUM_MCP_TOKEN");
  const url = new URL(process.env.SEESUM_MCP_URL ?? "http://127.0.0.1:9668/api/mcp");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) throw new Error("远程 MCP 连接必须使用 HTTPS");
  const client = new Client({ name: "seesum-stdio-bridge", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const server = new Server({ name: "seesum", version: "1.0.0" }, {
    capabilities: { tools: {}, resources: {}, prompts: {} }, instructions: client.getInstructions()
  });
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const result = await client.listTools();
    if (result.tools.some((tool) => tool.name === "seesum_upload_image")) result.tools.push({
      name: "seesum_upload_local_image", description: "上传用户指定或 agent 生成的本地图片（最大 10 MiB），可保存抠图后的透明 PNG。仅本地桥接可用；此工具不执行抠图。",
      inputSchema: { type: "object", properties: {
        assetId: { type: "string" }, filePath: { type: "string", description: "图片绝对路径" },
        expectedUpdatedAt: { type: "string" }, setAsCover: { type: "boolean", default: false }
      }, required: ["assetId", "filePath", "expectedUpdatedAt"], additionalProperties: false },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
    });
    return result;
  });
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    if (params.name !== "seesum_upload_local_image") return client.callTool(params);
    try {
      if (!(await client.listTools()).tools.some((tool) => tool.name === "seesum_upload_image")) throw new Error("当前服务未开放图片写入，请检查只读模式");
      const value = localUpload.parse(params.arguments);
      if (!path.isAbsolute(value.filePath)) throw new Error("请提供图片绝对路径");
      const file = await open(value.filePath, "r");
      let bytes;
      try {
        const info = await file.stat();
        if (!info.isFile() || info.size > 10 * 1024 * 1024) throw new Error("图片必须是最大 10 MiB 的普通文件");
        // Bound the read even if another process grows the file after stat().
        const buffer = Buffer.alloc(10 * 1024 * 1024 + 1);
        let total = 0;
        while (total < buffer.length) {
          const read = await file.read(buffer, total, buffer.length - total, null);
          if (!read.bytesRead) break;
          total += read.bytesRead;
        }
        if (total > 10 * 1024 * 1024) throw new Error("图片不能超过 10 MiB");
        bytes = buffer.subarray(0, total);
      } finally { await file.close(); }
      return client.callTool({ name: "seesum_upload_image", arguments: {
        assetId: value.assetId, expectedUpdatedAt: value.expectedUpdatedAt, setAsCover: value.setAsCover,
        fileName: path.basename(value.filePath), base64: bytes.toString("base64")
      } });
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "本地图片读取失败" }] };
    }
  });
  server.setRequestHandler(ListResourcesRequestSchema, (request) => client.listResources(request.params));
  server.setRequestHandler(ReadResourceRequestSchema, (request) => client.readResource(request.params));
  server.setRequestHandler(ListPromptsRequestSchema, (request) => client.listPrompts(request.params));
  server.setRequestHandler(GetPromptRequestSchema, (request) => client.getPrompt(request.params));
  const close = async () => { await client.close(); await server.close(); };
  process.once("SIGINT", () => { void close(); });
  process.once("SIGTERM", () => { void close(); });
  const transport = new StdioServerTransport();
  transport.onclose = () => { void client.close(); };
  await server.connect(transport);
}

main().catch((error) => { console.error("[SeeSum MCP]", error.message); process.exitCode = 1; });
