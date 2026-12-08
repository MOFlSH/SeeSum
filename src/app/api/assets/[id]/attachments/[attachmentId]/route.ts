import { unlink } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function uploadPathToDisk(filePath: string) {
  if (!filePath.startsWith("/uploads/")) return null;
  const diskPath = path.resolve(process.cwd(), filePath.slice(1));
  const uploadsRoot = path.resolve(process.cwd(), "uploads");
  return diskPath.startsWith(uploadsRoot) ? diskPath : null;
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await context.params;
  const attachment = await prisma.attachment.findFirst({ where: { id: attachmentId, assetId: id } });
  if (!attachment) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });

  await prisma.attachment.delete({ where: { id: attachment.id } });

  const diskPath = uploadPathToDisk(attachment.filePath);
  if (diskPath) {
    await unlink(diskPath).catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
