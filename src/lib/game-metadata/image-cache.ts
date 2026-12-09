/**
 * 游戏封面图片本地缓存
 *
 * 参见 PRD 6.12 图片下载与安全
 * 保存路径：uploads/games/{gameId}/images/original-{hash}.jpg
 *           uploads/games/{gameId}/thumbs/cover-{hash}.webp
 */

import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { safeFileName } from "@/lib/thumbnail";
import { downloadGameImage } from "./image-safety";

export type GameImageCacheResult =
  | { ok: true; localPath: string; thumbnailPath: string }
  | { ok: false; error: string };

const MAX_INPUT_PIXELS = 40_000_000;
const UPLOAD_IMAGE_FORMATS = ["png", "jpeg", "webp", "avif", "heif"];

/**
 * 从远程 URL 下载游戏封面并生成缩略图
 * 失败不影响游戏保存，保留外部 coverUrl 作为待重试来源
 */
export async function cacheGameCover(gameId: string, remoteUrl: string): Promise<GameImageCacheResult> {
  const download = await downloadGameImage(remoteUrl);
  if (!download.ok) {
    return { ok: false, error: download.error };
  }

  const hash = Math.abs(hashString(remoteUrl)).toString(36);
  return writeGameCoverFiles(gameId, download.bytes, hash, guessExtension(download.contentType));
}

/**
 * 保存用户自主上传的封面图片。
 * 先用 sharp 校验格式和像素上限，拒绝 SVG、动图与伪装成图片的文件。
 */
export async function cacheGameCoverBytes(
  gameId: string,
  bytes: Buffer,
  contentType: string
): Promise<GameImageCacheResult> {
  let format: string | undefined;
  try {
    const metadata = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    format = metadata.format;
    if (!format || !UPLOAD_IMAGE_FORMATS.includes(format) || (metadata.pages ?? 1) > 1) {
      return { ok: false, error: "仅支持 PNG、JPEG、WebP、AVIF、HEIF 静态图片" };
    }
  } catch {
    return { ok: false, error: "无法解析图片，请确认文件未损坏" };
  }

  return writeGameCoverFiles(gameId, bytes, randomUUID().slice(0, 8), guessExtension(contentType, format));
}

async function writeGameCoverFiles(
  gameId: string,
  bytes: Buffer,
  key: string,
  ext: string
): Promise<GameImageCacheResult> {
  const baseDir = path.join(process.cwd(), "uploads", "games", gameId);
  const imageDir = path.join(baseDir, "images");
  const thumbDir = path.join(baseDir, "thumbs");
  await mkdir(imageDir, { recursive: true });
  await mkdir(thumbDir, { recursive: true });

  const stamp = Date.now();
  const originalFileName = `${stamp}-${key}${ext}`;
  const thumbFileName = `${stamp}-${key}.webp`;
  const originalDiskPath = path.join(imageDir, originalFileName);
  const thumbDiskPath = path.join(thumbDir, thumbFileName);

  try {
    await writeFile(originalDiskPath, bytes);
    await writeFile(thumbDiskPath, await generateCoverThumbnail(bytes));
  } catch {
    return { ok: false, error: "图片写入本地失败" };
  }

  return {
    ok: true,
    localPath: `/uploads/games/${gameId}/images/${originalFileName}`,
    thumbnailPath: `/uploads/games/${gameId}/thumbs/${thumbFileName}?v=${stamp}`
  };
}

/**
 * 生成游戏封面缩略图
 * 保留原始宽高比，卡片与详情都用 contain 展示，横版截图和竖版封面都不会被裁切。
 */
async function generateCoverThumbnail(bytes: Buffer): Promise<Buffer> {
  return await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize(600, 600, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

function guessExtension(contentType: string, format?: string): string {
  if (format === "png" || contentType.includes("png")) return ".png";
  if (format === "webp" || contentType.includes("webp")) return ".webp";
  if (format === "avif" || contentType.includes("avif")) return ".avif";
  if (format === "heif" || contentType.includes("heif")) return ".heif";
  if (format === "gif" || contentType.includes("gif")) return ".gif";
  return ".jpg";
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return h;
}

/**
 * 生成安全的本地文件名
 */
export function safeGameFileName(name: string): string {
  return safeFileName(name);
}
