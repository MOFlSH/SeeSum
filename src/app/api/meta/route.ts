import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const [categories, tags, locations] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.tag.findMany({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
    prisma.location.findMany({ where: { isArchived: false }, include: { parent: true, assets: { where: { deletedAt: null } } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] })
  ]);
  return NextResponse.json({ categories, tags, locations });
}

export async function POST(request: Request) {
  const body = await request.json();
  if (body.type === "category") {
    const item = await prisma.category.upsert({
      where: { id: body.id ?? "" },
      update: { name: body.name, color: body.color, icon: body.icon, isEnabled: body.isEnabled ?? true },
      create: { name: body.name, color: body.color ?? "#1c3a13", icon: body.icon ?? "Box", isEnabled: body.isEnabled ?? true }
    });
    return NextResponse.json(item);
  }
  if (body.type === "tag") {
    const item = await prisma.tag.upsert({
      where: { id: body.id ?? "" },
      update: { name: body.name, color: body.color ?? "#d3fa99", group: body.group || null },
      create: { name: body.name, color: body.color ?? "#d3fa99", group: body.group || null }
    });
    return NextResponse.json(item);
  }
  if (body.type === "location") {
    const item = await prisma.location.upsert({
      where: { id: body.id ?? "" },
      update: { name: body.name, parentId: body.parentId || null, icon: body.icon ?? "Home", color: body.color ?? "#6d8c89", description: body.description || null },
      create: { name: body.name, parentId: body.parentId || null, icon: body.icon ?? "Home", color: body.color ?? "#6d8c89", description: body.description || null }
    });
    return NextResponse.json(item);
  }
  return NextResponse.json({ error: "Unsupported metadata type" }, { status: 400 });
}
