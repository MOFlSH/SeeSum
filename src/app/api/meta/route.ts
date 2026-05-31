import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const [categories, tags, locations] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ sort: "asc" }, { name: "asc" }] }),
    prisma.tag.findMany({ orderBy: { name: "asc" } }),
    prisma.location.findMany({ include: { parent: true, assets: { where: { deletedAt: null } } }, orderBy: { name: "asc" } })
  ]);
  return NextResponse.json({ categories, tags, locations });
}

export async function POST(request: Request) {
  const body = await request.json();
  if (body.type === "category") {
    const item = await prisma.category.upsert({
      where: { id: body.id ?? "" },
      update: { name: body.name, color: body.color, icon: body.icon, enabled: body.enabled ?? true },
      create: { name: body.name, color: body.color ?? "#1c3a13", icon: body.icon ?? "Box" }
    });
    return NextResponse.json(item);
  }
  if (body.type === "tag") {
    const item = await prisma.tag.upsert({
      where: { id: body.id ?? "" },
      update: { name: body.name, color: body.color ?? "#d3fa99" },
      create: { name: body.name, color: body.color ?? "#d3fa99" }
    });
    return NextResponse.json(item);
  }
  if (body.type === "location") {
    const item = await prisma.location.upsert({
      where: { id: body.id ?? "" },
      update: { name: body.name, parentId: body.parentId || null },
      create: { name: body.name, parentId: body.parentId || null }
    });
    return NextResponse.json(item);
  }
  return NextResponse.json({ error: "Unsupported metadata type" }, { status: 400 });
}
