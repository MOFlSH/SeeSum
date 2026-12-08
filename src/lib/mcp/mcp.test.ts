import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, readdir, writeFile, mkdir, symlink } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:http";
import sharp from "sharp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { authorizeMcpRequest } from "./auth";
import { createAssetSchema, updateAssetSchema } from "./schemas";

let root: string;
let db: typeof import("../prisma").prisma;
let service: typeof import("./asset-service");
let images: typeof import("./images");
let routes: typeof import("../../app/api/mcp/route");
const uploads: string[] = [];
const originalDatabase = process.env.DATABASE_URL;
const originalToken = process.env.SEESUM_MCP_TOKEN;
const originalReadOnly = process.env.SEESUM_MCP_READ_ONLY;
const token = "test-only-token-".repeat(4);

before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "seesum-mcp-"));
  process.env.DATABASE_URL = `file:${path.join(root, "test.db")}`;
  process.env.SEESUM_MCP_TOKEN = token;
  delete process.env.SEESUM_MCP_READ_ONLY;
  execFileSync(process.execPath, ["prisma/init-db.cjs"], { env: process.env, stdio: "pipe" });
  db = (await import("../prisma")).prisma;
  service = await import("./asset-service");
  images = await import("./images");
  routes = await import("../../app/api/mcp/route");
});

after(async () => {
  await db?.$disconnect();
  await Promise.all(uploads.map((id) => rm(path.join(process.cwd(), "uploads", "assets", id), { recursive: true, force: true })));
  if (root) await rm(root, { recursive: true, force: true });
  for (const [key, value] of Object.entries({ DATABASE_URL: originalDatabase, SEESUM_MCP_TOKEN: originalToken, SEESUM_MCP_READ_ONLY: originalReadOnly })) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("MCP rejects unauthenticated callers and untrusted origins/hosts", () => {
  const env = { SEESUM_MCP_TOKEN: token };
  const request = (url = "http://127.0.0.1:9668/api/mcp", headers = {}) => new Request(url, { headers: { Authorization: `Bearer ${token}`, ...headers } });
  assert.equal(authorizeMcpRequest(request(), {})?.status, 503);
  assert.equal(authorizeMcpRequest(request(), env), null);
  assert.equal(authorizeMcpRequest(request(undefined, { Authorization: "Bearer wrong" }), env)?.status, 401);
  assert.equal(authorizeMcpRequest(request(undefined, { Origin: "https://evil.example" }), env)?.status, 403);
  assert.equal(authorizeMcpRequest(request("http://evil.example/api/mcp"), env)?.status, 403);
  assert.equal(authorizeMcpRequest(request("https://assets.example/api/mcp"), { ...env, SEESUM_MCP_ALLOWED_ORIGINS: "https://assets.example" }), null);
});

test("MCP schemas reject impossible dates, unknown fields, invalid money and duplicate tags", () => {
  for (const fields of [{ name: "x", price: -1 }, { name: "x", purchaseDate: "2026-02-30" }, { name: "x", purchaseDate: "2026-13-01" }, { name: "x", isSubscription: true }, { name: "x", tagIds: ["one", "one"] }]) assert.equal(createAssetSchema.safeParse({ fields }).success, false);
  assert.equal(updateAssetSchema.safeParse({ assetId: "x", expectedUpdatedAt: new Date().toISOString(), changes: {} }).success, false);
  assert.equal(createAssetSchema.parse({ fields: { name: "x", price: 0, purchaseDate: "2024-02-29" } }).dryRun, true);
});

test("asset previews, partial writes, conflicts and trash preserve data and cost rules", async () => {
  const category = await db.category.create({ data: { name: "测试分类" } });
  const tag = await db.tag.create({ data: { name: "测试标签" } });
  const fields = { name: "测试相机", price: 1200, notes: "保留备注", purchaseDate: "2026-01-01", categoryId: category.id, tagIds: [tag.id] };
  const preview = await service.createMcpAsset({ fields });
  assert.equal("dryRun" in preview && preview.dryRun, true);
  assert.equal(await db.asset.count(), 0);
  const asset = await service.createMcpAsset({ fields, dryRun: false });
  assert.ok("id" in asset);
  if (!("id" in asset)) return;
  await db.maintenanceRecord.create({ data: { assetId: asset.id, date: new Date(), type: "维修", cost: 50, includeInCost: true } });
  await db.addOn.create({ data: { assetId: asset.id, name: "镜头盖", amount: 20, includeInCost: true, included: true } });
  await db.addOn.create({ data: { assetId: asset.id, name: "排除", amount: 999, includeInCost: false, included: false } });
  const request = { assetId: asset.id, expectedUpdatedAt: asset.updatedAt.toISOString(), changes: { name: "新相机名" } };
  await service.updateMcpAsset(request);
  assert.equal((await service.getMcpAsset(asset.id)).name, fields.name);
  await service.updateMcpAsset({ ...request, dryRun: false });
  const updated = await service.getMcpAsset(asset.id);
  assert.equal(updated.name, "新相机名");
  assert.equal(updated.price, 1200);
  assert.equal(updated.notes, fields.notes);
  assert.equal(updated.categoryId, category.id);
  assert.equal(updated.tags[0].tagId, tag.id);
  assert.equal(updated.totalCost, 1270);
  await assert.rejects(() => service.updateMcpAsset({ ...request, dryRun: false }), /其他操作修改/);
  await assert.rejects(() => service.updateMcpAsset({ ...request, expectedUpdatedAt: updated.updatedAt.toISOString(), changes: { name: "应回滚", tagIds: ["missing"] }, dryRun: false }), /标签不存在/);
  assert.equal((await service.getMcpAsset(asset.id)).name, "新相机名");
  await service.updateMcpAsset({ ...request, expectedUpdatedAt: updated.updatedAt.toISOString(), changes: { notes: null, tagIds: [], status: "SOLD", soldPrice: 0, soldDate: "2026-12-01" }, dryRun: false });
  const sold = await service.getMcpAsset(asset.id);
  assert.equal(sold.notes, null); assert.equal(sold.tags.length, 0); assert.equal(sold.netCost, 1270);
  await service.trashMcpAsset(asset.id, sold.updatedAt.toISOString(), true);
  assert.equal((await service.listMcpAssets({})).total, 1);
  await service.trashMcpAsset(asset.id, sold.updatedAt.toISOString(), false);
  assert.equal((await service.listMcpAssets({})).total, 0);
  await assert.rejects(() => service.getMcpAsset(asset.id), /回收站/);
  const subscription = await db.asset.create({ data: { assetCode: "SUB-TEST", name: "订阅", isSubscription: true } });
  await assert.rejects(() => service.updateMcpAsset({ assetId: subscription.id, expectedUpdatedAt: subscription.updatedAt.toISOString(), changes: { name: "不允许" }, dryRun: false }), /订阅服务/);
});

test("image upload preserves alpha, returns readable original, and retains cover unless requested", async () => {
  const asset = await db.asset.create({ data: { assetCode: "IMAGE-TEST", name: "图片测试" } });
  uploads.push(asset.id);
  const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 80, g: 100, b: 80, alpha: 0.5 } } }).png().toBuffer();
  assert.throws(() => images.decodeImageBase64("data:image/png;base64,YQ=="));
  const request = { assetId: asset.id, expectedUpdatedAt: asset.updatedAt.toISOString(), base64: png.toString("base64"), fileName: "cutout.png" };
  const uploaded = await images.uploadMcpImage(request);
  assert.equal((await service.getMcpAsset(asset.id)).coverImage, null);
  const result = await images.getMcpImage(asset.id, uploaded.attachmentId);
  assert.equal((await sharp(Buffer.from(result.data, "base64")).metadata()).hasAlpha, true);
  const stored = await images.readStoredAssetImage(asset.id, uploaded.originalPath);
  const raw = await sharp(stored).raw().toBuffer();
  assert.ok(raw[3] > 0 && raw[3] < 255);
  const covered = await images.uploadMcpImage({ ...request, expectedUpdatedAt: uploaded.updatedAt.toISOString(), setAsCover: true });
  assert.equal((await service.getMcpAsset(asset.id)).coverImage, covered.thumbnailPath);
  await assert.rejects(() => images.uploadMcpImage(request), /其他操作修改/);
  assert.equal((await readdir(path.join(process.cwd(), "uploads", "assets", asset.id, "images"))).length, 2);
  await assert.rejects(() => images.readStoredAssetImage(asset.id, `/uploads/assets/${asset.id}/images/../../secret.png`));
  await assert.rejects(() => images.readStoredAssetImage("another", uploaded.originalPath));
  const outside = path.join(root, "secret.png");
  await writeFile(outside, png);
  const assetRoot = path.join(root, "assets", "symlink-test");
  await mkdir(path.join(assetRoot, "images"), { recursive: true });
  await symlink(outside, path.join(assetRoot, "images", "link.png"));
  await assert.rejects(() => images.readStoredAssetImage("symlink-test", "/uploads/assets/symlink-test/images/link.png", path.join(root, "assets")), /路径无效/);
});

test("SDK HTTP and stdio clients initialize, discover tools, edit assets and upload a local cutout", async () => {
  const listener = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const response = await (req.method === "POST" ? routes.POST : routes.GET)(new Request(`http://${req.headers.host}/api/mcp`, {
        method: req.method, headers: req.headers as Record<string, string>, ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {})
      }));
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(500); res.end(); }
  });
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  const address = listener.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api/mcp`;
  const http = new Client({ name: "http-test", version: "1" });
  const stdio = new Client({ name: "stdio-test", version: "1" });
  try {
    await http.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    assert.equal((await http.listTools()).tools.length, 8);
    assert.equal((await http.listResources()).resources[0].uri, "seesum://guide/assets");
    assert.equal((await http.listPrompts()).prompts[0].name, "manage-asset");
    assert.ok((await http.getPrompt({ name: "manage-asset", arguments: { request: "添加照片中的相机" } })).messages.length);
    const created = await http.callTool({ name: "seesum_create_asset", arguments: { fields: { name: "HTTP 创建", price: 42 }, dryRun: false } });
    assert.equal(created.isError, undefined);
    const asset = created.structuredContent as { id: string; updatedAt: string };
    uploads.push(asset.id);
    await stdio.connect(new StdioClientTransport({ command: process.execPath, args: [path.resolve("scripts/mcp-stdio.mjs")], env: { PATH: process.env.PATH!, SEESUM_MCP_URL: url, SEESUM_MCP_TOKEN: token }, stderr: "pipe" }));
    assert.ok((await stdio.listTools()).tools.some((tool) => tool.name === "seesum_upload_local_image"));
    const local = path.join(root, "local-cutout.png");
    await sharp({ create: { width: 32, height: 32, channels: 4, background: { r: 90, g: 100, b: 80, alpha: 0.6 } } }).png().toFile(local);
    const upload = await stdio.callTool({ name: "seesum_upload_local_image", arguments: { assetId: asset.id, expectedUpdatedAt: asset.updatedAt, filePath: local, setAsCover: true } });
    assert.equal(upload.isError, undefined);
    assert.ok((await service.getMcpAsset(asset.id)).coverImage);
    const image = await http.callTool({ name: "seesum_read_image", arguments: { assetId: asset.id } });
    assert.equal((image.content as { type: string }[])[0].type, "image");
    process.env.SEESUM_MCP_READ_ONLY = "true";
    assert.equal((await http.listTools()).tools.length, 4);
    const blocked = await http.callTool({ name: "seesum_create_asset", arguments: { fields: { name: "禁止写入" }, dryRun: false } });
    assert.equal(blocked.isError, true);
    assert.ok(!(await stdio.listTools()).tools.some((tool) => tool.name === "seesum_upload_local_image"));
    const localBlocked = await stdio.callTool({ name: "seesum_upload_local_image", arguments: { assetId: asset.id, expectedUpdatedAt: asset.updatedAt, filePath: "/must-not-be-read.png" } });
    assert.equal(localBlocked.isError, true);
    assert.match((localBlocked.content as { text: string }[])[0].text, /只读模式/);
  } finally {
    delete process.env.SEESUM_MCP_READ_ONLY;
    await stdio.close(); await http.close();
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
});
