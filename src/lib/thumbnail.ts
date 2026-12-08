import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { resolveAssetStorageDir, safeFileName } from "@/lib/upload";

export { safeFileName } from "@/lib/upload";

async function stickerThumbnail(bytes: Buffer) {
  const base = await sharp(bytes)
    .rotate()
    .ensureAlpha()
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 })
    .resize(420, 420, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({ top: 42, bottom: 50, left: 42, right: 50, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const alpha = sharp(base).extractChannel("alpha");
  const outlineMask = await alpha.clone().dilate(13).blur(1).toBuffer();
  const shadowMask = await sharp(outlineMask).blur(14).linear(0.16, 0).toBuffer();
  const outline = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#ffffff" } }).joinChannel(outlineMask).png().toBuffer();
  const shadow = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#2f322c" } }).joinChannel(shadowMask).png().toBuffer();

  return sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: shadow, top: 7, left: 0 },
      { input: outline, top: 0, left: 0 },
      { input: base, top: 0, left: 0 }
    ])
    .webp({ quality: 86 })
    .toBuffer();
}

export async function saveAssetImage(
  assetId: string,
  bytes: Buffer,
  originalName: string,
  uploadsRoot = path.resolve(process.cwd(), "uploads", "assets")
) {
  const baseDir = resolveAssetStorageDir(uploadsRoot, assetId);
  const imageDir = path.join(baseDir, "images");
  const thumbDir = path.join(baseDir, "thumbs");
  const parsed = path.parse(safeFileName(originalName));
  const stamp = Date.now();
  const originalFileName = `${stamp}-${parsed.name || "image"}${parsed.ext || ".jpg"}`;
  const thumbFileName = `${stamp}-${parsed.name || "image"}-thumb.webp`;
  const originalDiskPath = path.join(imageDir, originalFileName);
  const thumbDiskPath = path.join(thumbDir, thumbFileName);

  const thumbnailBytes = await stickerThumbnail(bytes);
  await mkdir(imageDir, { recursive: true });
  await mkdir(thumbDir, { recursive: true });
  try {
    await writeFile(originalDiskPath, bytes);
    await writeFile(thumbDiskPath, thumbnailBytes);
  } catch (error) {
    await Promise.all([
      unlink(originalDiskPath).catch(() => undefined),
      unlink(thumbDiskPath).catch(() => undefined)
    ]);
    throw error;
  }

  return {
    originalPath: `/uploads/assets/${assetId}/images/${originalFileName}`,
    thumbnailPath: `/uploads/assets/${assetId}/thumbs/${thumbFileName}?v=${stamp}`
  };
}
