/**
 * 游戏封面图片本地缓存
 *
 * 参见 PRD 6.12 图片下载与安全
 * 保存路径：uploads/games/{gameId}/images/original-{hash}.jpg
 *           uploads/games/{gameId}/thumbs/cover-{hash}.webp
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { safeFileName } from "@/lib/thumbnail";
import { downloadGameImage } from "./image-safety";

export type GameImageCacheResult =
  | { ok: true; localPath: string; thumbnailPath: string }
  | { ok: false; error: string };

/**
 * 从远程 URL 下载游戏封面并生成缩略图
 * 失败不影响游戏保存，保留外部 coverUrl 作为待重试来源
 */
export async function cacheGameCover(gameId: string, remoteUrl: string): Promise<GameImageCacheResult> {
  const download = await downloadGameImage(remoteUrl);
  if (!download.ok) {
    return { ok: false, error: download.error };
  }

  const baseDir = path.join(process.cwd(), "uploads", "games", gameId);
  const imageDir = path.join(baseDir, "images");
  const thumbDir = path.join(baseDir, "thumbs");
  await mkdir(imageDir, { recursive: true });
  await mkdir(thumbDir, { recursive: true });

  const stamp = Date.now();
  const hash = Math.abs(hashString(remoteUrl)).toString(36);
  const ext = guessExtension(download.contentType);
  const originalFileName = `${stamp}-${hash}${ext}`;
  const thumbFileName = `${stamp}-${hash}.webp`;
  const originalDiskPath = path.join(imageDir, originalFileName);
  const thumbDiskPath = path.join(thumbDir, thumbFileName);

  try {
    await writeFile(originalDiskPath, download.bytes);
    await writeFile(thumbDiskPath, await generateCoverThumbnail(download.bytes));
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
 * 游戏封面通常是竖向 3:4，缩略图统一为 300x400
 */
async function generateCoverThumbnail(bytes: Buffer): Promise<Buffer> {
  return await sharp(bytes)
    .rotate()
    .resize(300, 400, { fit: "cover", position: "centre" })
    .webp({ quality: 82 })
    .toBuffer();
}

function guessExtension(contentType: string): string {
  if (contentType.includes("png")) return ".png";
  if (contentType.includes("webp")) return ".webp";
  if (contentType.includes("gif")) return ".gif";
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
