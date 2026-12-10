import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const [categories, tags, locations, paymentMethods] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.tag.findMany({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
    prisma.location.findMany({ where: { isArchived: false }, include: { parent: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    // 订阅列表的付款方式筛选需要真实存在的取值，按独立元数据加载，不跟随列表请求。
    prisma.asset.findMany({
      where: { isSubscription: true, deletedAt: null, paymentMethod: { not: null } },
      select: { paymentMethod: true },
      distinct: ["paymentMethod"],
      orderBy: { paymentMethod: "asc" }
    })
  ]);
  return NextResponse.json({
    categories, tags, locations,
    // 保留数据库原文：列表筛选按原值精确匹配，裁剪后的选项会筛不到带空格的历史记录。
    paymentMethods: paymentMethods
      .map((row) => row.paymentMethod)
      .filter((value): value is string => Boolean(value && value.trim()))
  });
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
