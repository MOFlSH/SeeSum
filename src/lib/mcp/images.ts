import { realpath, stat, readFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { prisma } from "../prisma";
import { saveAssetImage } from "../thumbnail";
import { COVER_MAX_BYTES, assertUploadSize, readResponseBodyWithLimit, REMOTE_TIMEOUT_MS } from "../upload";
import { fetchSafeRemoteUrl } from "../url-validator";
import { McpAssetError, nextRevision, requireMcpAsset } from "./asset-service";
import { imageUploadSchema } from "./schemas";

const MAX_PIXELS = 40_000_000;

export function decodeImageBase64(value: string) {
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new McpAssetError("请提供纯 base64 图片，不要带 data: 前缀");
  assertUploadSize(value.length / 4 * 3 - (value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0), COVER_MAX_BYTES);
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) throw new McpAssetError("base64 图片编码无效");
  return bytes;
}

// Only images belonging to this asset are readable; no arbitrary server paths or URLs.
export async function readStoredAssetImage(assetId: string, publicPath: string, uploadsRoot = path.resolve(process.cwd(), "uploads", "assets")) {
  const clean = publicPath.split("?")[0];
  const prefix = `/uploads/assets/${assetId}/`;
  if (!clean.startsWith(prefix)) throw new McpAssetError("图片不属于当前资产，请先上传图片");
  const relative = clean.slice(prefix.length);
  if (!/^(images|thumbs|attachments)\/[A-Za-z0-9_.\-\u4e00-\u9fa5]+$/.test(relative) || relative.includes("..")) throw new McpAssetError("图片路径无效");
  const storageRoot = await realpath(uploadsRoot);
  const root = await realpath(path.join(storageRoot, assetId));
  if (!root.startsWith(`${storageRoot}${path.sep}`)) throw new McpAssetError("图片路径无效");
  const file = await realpath(path.join(root, relative));
  if (!file.startsWith(`${root}${path.sep}`)) throw new McpAssetError("图片路径无效");
  const info = await stat(file);
  assertUploadSize(info.size, COVER_MAX_BYTES);
  return readFile(file);
}

export async function getMcpImage(assetId: string, attachmentId?: string) {
  const source = await prisma.$transaction(async (tx) => {
    const asset = await requireMcpAsset(tx, assetId);
    if (!attachmentId) {
      if (!asset.coverImage) throw new McpAssetError("资产还没有封面");
      return asset.coverImage;
    }
    const attachment = await tx.attachment.findFirst({ where: { id: attachmentId, assetId }, select: { filePath: true } });
    if (!attachment) throw new McpAssetError("图片附件不存在");
    return attachment.filePath;
  });
  const bytes = await readStoredAssetImage(assetId, source);
  // Smaller image content avoids flooding the agent context; source files remain intact.
  const image = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  return { type: "image" as const, data: image.toString("base64"), mimeType: "image/png" };
}

export async function uploadMcpImage(input: unknown) {
  const value = imageUploadSchema.parse(input);
  await requireMcpAsset(prisma, value.assetId, value.expectedUpdatedAt);
  let bytes: Buffer;
  if (value.base64) {
    bytes = decodeImageBase64(value.base64);
  } else {
    const signal = AbortSignal.timeout(REMOTE_TIMEOUT_MS);
    const remote = await fetchSafeRemoteUrl(value.url!, { signal });
    if (!remote.ok) throw new McpAssetError(remote.error);
    if (!remote.response.ok || !remote.response.headers.get("content-type")?.startsWith("image/")) throw new McpAssetError("远程地址未返回图片");
    bytes = await readResponseBodyWithLimit(remote.response, COVER_MAX_BYTES, signal);
  }
  // Decode and re-encode, rejecting SVG / animated content and preserving alpha.
  const metadata = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).metadata();
  if (!["png", "jpeg", "webp", "avif", "heif"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1) throw new McpAssetError("仅支持 PNG、JPEG、WebP、AVIF、HEIF 静态图片");
  const png = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).rotate().png().toBuffer();
  assertUploadSize(png.length, COVER_MAX_BYTES);
  const saved = await saveAssetImage(value.assetId, png, `${randomUUID()}.png`);
  try {
    return await prisma.$transaction(async (tx) => {
      const asset = await requireMcpAsset(tx, value.assetId, value.expectedUpdatedAt);
      const result = await tx.asset.updateMany({
        where: { id: value.assetId, deletedAt: null, isSubscription: false, updatedAt: new Date(value.expectedUpdatedAt) },
        data: { updatedAt: nextRevision(asset.updatedAt), ...(value.setAsCover ? { coverImage: saved.thumbnailPath } : {}) }
      });
      if (result.count !== 1) throw new McpAssetError("资产已变更，请重新读取后上传");
      const attachment = await tx.attachment.create({ data: {
        assetId: value.assetId, fileName: value.fileName, filePath: saved.originalPath, fileType: "image/png", fileSize: png.length
      } });
      return { ...saved, attachmentId: attachment.id, setAsCover: value.setAsCover, updatedAt: (await requireMcpAsset(tx, value.assetId)).updatedAt };
    });
  } catch (error) {
    await Promise.all([saved.originalPath, saved.thumbnailPath].map((file) => unlink(path.join(process.cwd(), file.split("?")[0])).catch(() => undefined)));
    throw error;
  }
}
