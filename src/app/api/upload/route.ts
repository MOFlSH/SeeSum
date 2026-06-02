import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveAssetImage, safeFileName } from "@/lib/thumbnail";
import { fetchSafeRemoteUrl } from "@/lib/url-validator";

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  const sourceUrl = String(form.get("url") ?? "");
  const assetId = String(form.get("assetId") ?? "");
  if (!assetId) return NextResponse.json({ error: "Missing assetId" }, { status: 400 });

  let bytes: Buffer;
  let fileName: string;
  let fileType: string;

  if (file instanceof File) {
    bytes = Buffer.from(await file.arrayBuffer());
    fileName = file.name;
    fileType = file.type || "application/octet-stream";
  } else if (sourceUrl) {
    const remote = await fetchSafeRemoteUrl(sourceUrl);
    if (!remote.ok) return NextResponse.json({ error: remote.error }, { status: 400 });
    const { response, url } = remote;
    if (!response.ok) return NextResponse.json({ error: "Unable to fetch image URL" }, { status: 400 });
    const contentType = response.headers.get("content-type") ?? "application/octet-stream";
    if (!contentType.startsWith("image/")) return NextResponse.json({ error: "URL is not an image" }, { status: 400 });
    bytes = Buffer.from(await response.arrayBuffer());
    const urlName = safeFileName(decodeURIComponent(url.pathname.split("/").pop() || "remote-cover.jpg"));
    fileName = urlName.includes(".") ? urlName : `${urlName}.jpg`;
    fileType = contentType;
  } else {
    return NextResponse.json({ error: "Missing file or URL" }, { status: 400 });
  }

  const isImage = fileType.startsWith("image/");
  let stored = isImage ? await saveAssetImage(assetId, bytes, fileName) : null;
  if (!stored) {
    const dir = path.join(process.cwd(), "uploads", "assets", assetId, "attachments");
    await mkdir(dir, { recursive: true });
    const safeName = `${Date.now()}-${safeFileName(fileName)}`;
    await writeFile(path.join(dir, safeName), bytes);
    stored = { originalPath: `/uploads/assets/${assetId}/attachments/${safeName}`, thumbnailPath: "" };
  }
  const attachment = await prisma.attachment.create({
    data: { assetId, fileName, filePath: stored?.originalPath ?? "", fileType, fileSize: bytes.length }
  });
  return NextResponse.json({ ...attachment, thumbnailPath: stored?.thumbnailPath ?? null });
}
