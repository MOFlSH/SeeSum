import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const contentTypes: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".pdf": "application/pdf"
};

export async function GET(_: Request, context: { params: Promise<{ path: string[] }> }) {
  try {
    const { path: parts } = await context.params;
    const file = path.join(process.cwd(), "uploads", ...parts);
    const bytes = await readFile(file);
    return new NextResponse(bytes, {
      headers: {
        "content-type": contentTypes[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable"
      }
    });
  } catch {
    return new NextResponse("File Not Found", { status: 404 });
  }
}
