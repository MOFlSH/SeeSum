import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

const DEFAULT_CATEGORY_COLOR = "#6f8a72";
const DEFAULT_TAG_COLOR = "#d8eadf";

type CostAsset = {
  price: number;
  addOns: { amount: number; includeInCost: boolean }[];
  maintenanceRecords: { cost: number; includeInCost: boolean }[];
};

function totalCost(asset: CostAsset) {
  const addOnCost = asset.addOns.filter((item) => item.includeInCost).reduce((sum, item) => sum + item.amount, 0);
  const maintenanceCost = asset.maintenanceRecords.filter((item) => item.includeInCost).reduce((sum, item) => sum + item.cost, 0);
  return asset.price + addOnCost + maintenanceCost;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown) {
  const trimmed = text(value);
  return trimmed ? trimmed : null;
}

function slugify(name: string) {
  const ascii = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return ascii || `item-${randomUUID().slice(0, 8)}`;
}

async function uniqueSlug(name: string, currentId?: string) {
  const base = slugify(name);
  let candidate = base;
  let index = 2;
  while (await prisma.category.findFirst({ where: { slug: candidate, id: currentId ? { not: currentId } : undefined } })) {
    candidate = `${base}-${index}`;
    index += 1;
  }
  return candidate;
}

export async function GET() {
  const [categories, tags, uncategorizedAssets] = await Promise.all([
    prisma.category.findMany({
      include: {
        assets: {
          where: { deletedAt: null },
          select: {
            price: true,
            addOns: { select: { amount: true, includeInCost: true } },
            maintenanceRecords: { select: { cost: true, includeInCost: true } }
          }
        }
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.tag.findMany({
      include: {
        assets: {
          where: { asset: { deletedAt: null } },
          select: { assetId: true }
        }
      },
      orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.asset.count({ where: { deletedAt: null, categoryId: null } })
  ]);

  const categoryItems = categories.map((category) => ({
    ...category,
    assetCount: category.assets.length,
    totalCost: category.assets.reduce((sum, asset) => sum + totalCost(asset), 0),
    assets: undefined
  }));
  const tagItems = tags.map((tag) => ({
    ...tag,
    assetCount: tag.assets.length,
    assets: undefined
  }));

  return NextResponse.json({
    categories: categoryItems,
    tags: tagItems,
    summary: {
      categoryCount: categories.length,
      tagCount: tags.length,
      uncategorizedAssetCount: uncategorizedAssets,
      disabledCategoryCount: categories.filter((item) => !item.isEnabled).length
    }
  });
}

export async function POST(request: Request) {
  const body = await request.json();
  if (body.kind === "category") {
    const name = text(body.name);
    if (!name) return NextResponse.json({ error: "分类名称不能为空" }, { status: 400 });
    const item = await prisma.category.create({
      data: {
        name,
        slug: await uniqueSlug(name),
        icon: optionalText(body.icon) ?? "Box",
        color: optionalText(body.color) ?? DEFAULT_CATEGORY_COLOR,
        description: optionalText(body.description),
        sortOrder: Number(body.sortOrder ?? 0),
        isEnabled: body.isEnabled ?? true,
        isSystem: false
      }
    });
    return NextResponse.json(item);
  }

  if (body.kind === "tag") {
    const name = text(body.name);
    if (!name) return NextResponse.json({ error: "标签名称不能为空" }, { status: 400 });
    const item = await prisma.tag.create({
      data: {
        name,
        color: optionalText(body.color) ?? DEFAULT_TAG_COLOR,
        group: optionalText(body.group),
        description: optionalText(body.description),
        sortOrder: Number(body.sortOrder ?? 0),
        isSystem: false
      }
    });
    return NextResponse.json(item);
  }

  return NextResponse.json({ error: "Unsupported taxonomy kind" }, { status: 400 });
}

export async function PUT(request: Request) {
  const body = await request.json();
  const id = text(body.id);
  if (!id) return NextResponse.json({ error: "缺少对象 ID" }, { status: 400 });

  if (body.kind === "category") {
    const name = text(body.name);
    if (!name) return NextResponse.json({ error: "分类名称不能为空" }, { status: 400 });
    const item = await prisma.category.update({
      where: { id },
      data: {
        name,
        slug: await uniqueSlug(name, id),
        icon: optionalText(body.icon) ?? "Box",
        color: optionalText(body.color) ?? DEFAULT_CATEGORY_COLOR,
        description: optionalText(body.description),
        isEnabled: body.isEnabled ?? true
      }
    });
    return NextResponse.json(item);
  }

  if (body.kind === "tag") {
    const name = text(body.name);
    if (!name) return NextResponse.json({ error: "标签名称不能为空" }, { status: 400 });
    const item = await prisma.tag.update({
      where: { id },
      data: {
        name,
        color: optionalText(body.color) ?? DEFAULT_TAG_COLOR,
        group: optionalText(body.group),
        description: optionalText(body.description)
      }
    });
    return NextResponse.json(item);
  }

  return NextResponse.json({ error: "Unsupported taxonomy kind" }, { status: 400 });
}

export async function PATCH(request: Request) {
  const body = await request.json();

  if (body.action === "mergeTag") {
    const sourceTagId = text(body.sourceTagId);
    const targetTagId = text(body.targetTagId);
    if (!sourceTagId || !targetTagId || sourceTagId === targetTagId) {
      return NextResponse.json({ error: "请选择有效的目标标签" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      const sourceLinks = await tx.assetTag.findMany({ where: { tagId: sourceTagId }, select: { assetId: true } });
      const targetLinks = await tx.assetTag.findMany({ where: { tagId: targetTagId }, select: { assetId: true } });
      const existing = new Set(targetLinks.map((item) => item.assetId));
      for (const link of sourceLinks) {
        if (!existing.has(link.assetId)) {
          await tx.assetTag.create({ data: { assetId: link.assetId, tagId: targetTagId } });
        }
      }
      await tx.assetTag.deleteMany({ where: { tagId: sourceTagId } });
      await tx.tag.delete({ where: { id: sourceTagId } });
    });

    return NextResponse.json({ ok: true });
  }

  if (body.action === "toggleCategory") {
    const id = text(body.id);
    const item = await prisma.category.update({ where: { id }, data: { isEnabled: Boolean(body.isEnabled) } });
    return NextResponse.json(item);
  }

  return NextResponse.json({ error: "Unsupported taxonomy action" }, { status: 400 });
}

export async function DELETE(request: Request) {
  const body = await request.json();
  const id = text(body.id);
  if (!id) return NextResponse.json({ error: "缺少对象 ID" }, { status: 400 });

  if (body.kind === "category") {
    const assetCount = await prisma.asset.count({ where: { categoryId: id, deletedAt: null } });
    if (assetCount > 0) {
      const migrateToCategoryId = text(body.migrateToCategoryId);
      if (!migrateToCategoryId || migrateToCategoryId === id) {
        return NextResponse.json({ error: "该分类下还有资产，请先选择迁移分类" }, { status: 400 });
      }
      await prisma.$transaction([
        prisma.asset.updateMany({ where: { categoryId: id }, data: { categoryId: migrateToCategoryId } }),
        prisma.category.delete({ where: { id } })
      ]);
      return NextResponse.json({ ok: true });
    }
    await prisma.category.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  }

  if (body.kind === "tag") {
    await prisma.tag.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported taxonomy kind" }, { status: 400 });
}
