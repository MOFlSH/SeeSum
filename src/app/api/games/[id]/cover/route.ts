import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertUploadSize, COVER_MAX_BYTES, UploadError } from "@/lib/upload";
import { updateGameCoverFromUpload, updateGameCoverFromUrl } from "@/lib/games/cover";

/**
 * POST /api/games/[id]/cover
 * 支持两种来源：
 *  - multipart/form-data 的 file 字段：用户自主上传的封面
 *  - JSON { url }: 从刮削候选中选择的远程图片（服务端下载并缓存到本地）
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "缺少上传文件" }, { status: 400 });
      }
      assertUploadSize(file.size, COVER_MAX_BYTES);
      const fileType = file.type || "application/octet-stream";
      if (!fileType.startsWith("image/")) {
        return NextResponse.json({ error: "封面必须是图片文件" }, { status: 400 });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const result = await updateGameCoverFromUpload(prisma, id, bytes, fileType);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
      }
      return NextResponse.json({ coverImage: result.coverImage });
    }

    const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
    const sourceUrl = typeof body?.url === "string" ? body.url.trim() : "";
    if (!sourceUrl) {
      return NextResponse.json({ error: "缺少上传文件或图片来源" }, { status: 400 });
    }

    const result = await updateGameCoverFromUrl(prisma, id, sourceUrl);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
    }
    return NextResponse.json({ coverImage: result.coverImage });
  } catch (error) {
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[games/cover] 保存封面失败", error);
    return NextResponse.json({ error: "封面保存失败，请稍后重试" }, { status: 500 });
  }
}