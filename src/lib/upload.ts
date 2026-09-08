import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const COVER_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const REMOTE_TIMEOUT_MS = 15_000;

export class UploadError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 413 | 504 = 400) {
    super(message);
    this.name = "UploadError";
  }
}

export function safeFileName(name: string) {
  return name.replace(/[^\w.\-\u4e00-\u9fa5]/g, "_");
}

export function resolveAssetStorageDir(uploadsRoot: string, assetId: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(assetId) || assetId === "." || assetId === "..") {
    throw new UploadError("无效的资产 ID");
  }
  const root = path.resolve(uploadsRoot);
  const target = path.resolve(root, assetId);
  if (!target.startsWith(`${root}${path.sep}`)) throw new UploadError("无效的资产 ID");
  return target;
}

export function assertUploadSize(size: number, limit: number) {
  if (!Number.isFinite(size) || size < 0 || size > limit) {
    throw new UploadError(`文件不能超过 ${Math.round(limit / 1024 / 1024)} MiB`, 413);
  }
}

export async function readResponseBodyWithLimit(response: Response, limit: number, signal?: AbortSignal) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) assertUploadSize(declared, limit);
  if (!response.body) return Buffer.alloc(0);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      if (signal?.aborted) throw new UploadError("远程读取超时", 504);
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      assertUploadSize(total, limit);
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (signal?.aborted) throw new UploadError("远程读取超时", 504);
    throw error;
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
}

type AttachmentInput<T> = {
  uploadsRoot: string;
  assetId: string;
  bytes: Buffer;
  fileName: string;
  fileType: string;
  createAttachment: (data: {
    assetId: string;
    fileName: string;
    filePath: string;
    fileType: string;
    fileSize: number;
  }) => Promise<T>;
};

export async function storeAttachment<T>(input: AttachmentInput<T>) {
  const assetDir = resolveAssetStorageDir(input.uploadsRoot, input.assetId);
  const dir = path.join(assetDir, "attachments");
  const cleanedName = safeFileName(input.fileName) || "attachment";
  const storedName = `${Date.now()}-${randomUUID()}-${cleanedName}`;
  const diskPath = path.join(dir, storedName);
  const publicPath = `/uploads/assets/${input.assetId}/attachments/${storedName}`;
  await mkdir(dir, { recursive: true });
  await writeFile(diskPath, input.bytes);
  try {
    return await input.createAttachment({
      assetId: input.assetId,
      fileName: input.fileName,
      filePath: publicPath,
      fileType: input.fileType,
      fileSize: input.bytes.length
    });
  } catch (error) {
    await unlink(diskPath).catch(() => undefined);
    throw error;
  }
}
