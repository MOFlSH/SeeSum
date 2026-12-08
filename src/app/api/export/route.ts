import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createBusinessBackup } from "@/lib/backup-service";

export async function GET() {
  const data = await createBusinessBackup(prisma);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="seesum-backup-${new Date().toISOString().slice(0, 10)}.json"`
    }
  });
}
