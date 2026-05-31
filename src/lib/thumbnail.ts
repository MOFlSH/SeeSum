import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export function safeFileName(name: string) {
  return name.replace(/[^\w.\-\u4e00-\u9fa5]/g, "_");
}

export async function saveAssetImage(assetId: string, bytes: Buffer, originalName: string) {
  const baseDir = path.join(process.cwd(), "uploads", "assets", assetId);
  const imageDir = path.join(baseDir, "images");
  const thumbDir = path.join(baseDir, "thumbs");
  await mkdir(imageDir, { recursive: true });
  await mkdir(thumbDir, { recursive: true });

  const parsed = path.parse(safeFileName(originalName));
  const stamp = Date.now();
  const originalFileName = `${stamp}-${parsed.name || "image"}${parsed.ext || ".jpg"}`;
  const thumbFileName = `${stamp}-${parsed.name || "image"}-thumb.webp`;
  const originalDiskPath = path.join(imageDir, originalFileName);
  const thumbDiskPath = path.join(thumbDir, thumbFileName);

  await writeFile(originalDiskPath, bytes);
  await sharp(bytes)
    .rotate()
    .resize(512, 512, { fit: "cover", position: "center" })
    .webp({ quality: 84 })
    .toFile(thumbDiskPath);

  return {
    originalPath: `/uploads/assets/${assetId}/images/${originalFileName}`,
    thumbnailPath: `/uploads/assets/${assetId}/thumbs/${thumbFileName}`
  };
}
