import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveAssetImage } from "@/lib/thumbnail";
import { fetchSafeRemoteUrl } from "@/lib/url-validator";
import {
  ATTACHMENT_MAX_BYTES,
  COVER_MAX_BYTES,
  REMOTE_TIMEOUT_MS,
  UploadError,
  assertUploadSize,
  readResponseBodyWithLimit,
  resolveAssetStorageDir,
  safeFileName,
  storeAttachment
} from "@/lib/upload";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    const sourceUrl = String(form.get("url") ?? "");
    const assetId = String(form.get("assetId") ?? "");
    const purpose = String(form.get("purpose") ?? "attachment");
    if (purpose !== "cover" && purpose !== "attachment") throw new UploadError("无效的上传用途");
    resolveAssetStorageDir(path.resolve(process.cwd(), "uploads", "assets"), assetId);
    const asset = await prisma.asset.findFirst({ where: { id: assetId, deletedAt: null }, select: { id: true } });
    if (!asset) throw new UploadError("资产不存在", 404);

    let bytes: Buffer;
    let fileName: string;
    let fileType: string;
    const limit = purpose === "cover" ? COVER_MAX_BYTES : ATTACHMENT_MAX_BYTES;

    if (file instanceof File) {
      assertUploadSize(file.size, limit);
      bytes = Buffer.from(await file.arrayBuffer());
      fileName = file.name;
      fileType = file.type || "application/octet-stream";
    } else if (sourceUrl) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
      try {
        const remote = await fetchSafeRemoteUrl(sourceUrl, { signal: controller.signal });
        if (!remote.ok) throw new UploadError(remote.error);
        const { response, url } = remote;
        if (!response.ok) throw new UploadError("无法读取远程图片");
        const contentType = response.headers.get("content-type") ?? "application/octet-stream";
        if (!contentType.startsWith("image/")) throw new UploadError("URL 不是图片");
        bytes = await readResponseBodyWithLimit(response, limit, controller.signal);
        const urlName = safeFileName(decodeURIComponent(url.pathname.split("/").pop() || "remote-cover.jpg"));
        fileName = urlName.includes(".") ? urlName : `${urlName}.jpg`;
        fileType = contentType;
      } catch (error) {
        if (controller.signal.aborted && !(error instanceof UploadError)) throw new UploadError("远程读取超时", 504);
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    } else {
      throw new UploadError("缺少文件或 URL");
    }

    if (purpose === "cover") {
      if (!fileType.startsWith("image/")) throw new UploadError("资产封面必须是图片");
      return NextResponse.json(await saveAssetImage(assetId, bytes, fileName));
    }

    const attachment = await storeAttachment({
      uploadsRoot: path.resolve(process.cwd(), "uploads", "assets"),
      assetId,
      bytes,
      fileName,
      fileType,
      createAttachment: (data) => prisma.attachment.create({ data })
    });
    return NextResponse.json(attachment);
  } catch (error) {
    if (error instanceof UploadError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[upload] 上传失败", error);
    return NextResponse.json({ error: "上传失败，请稍后重试" }, { status: 500 });
  }
}
