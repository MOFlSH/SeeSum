import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const data = {
    exportedAt: new Date().toISOString(),
    assets: await prisma.asset.findMany({ include: { category: true, location: true, tags: { include: { tag: true } }, maintenanceRecords: true, addOns: true, attachments: true, reminders: true } }),
    categories: await prisma.category.findMany(),
    tags: await prisma.tag.findMany(),
    locations: await prisma.location.findMany()
  };
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="seesum-backup-${new Date().toISOString().slice(0, 10)}.json"`
    }
  });
}
