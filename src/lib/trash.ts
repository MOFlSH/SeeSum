import path from "node:path";
import { rm } from "node:fs/promises";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type TrashSort = "deleted_desc" | "deleted_asc";

export function parseTrashQuery(searchParams: URLSearchParams): {
  search: string;
  categoryId: string;
  sort: TrashSort;
  where: Prisma.AssetWhereInput;
  orderBy: Prisma.AssetOrderByWithRelationInput;
} {
  const search = (searchParams.get("search") ?? "").trim();
  const categoryId = searchParams.get("categoryId") ?? "";
  const sort = searchParams.get("sort") === "deleted_asc" ? "deleted_asc" : "deleted_desc";

  return {
    search,
    categoryId,
    sort,
    where: {
      deletedAt: { not: null },
      categoryId: categoryId || undefined,
      OR: search
        ? [
            { name: { contains: search } },
            { assetCode: { contains: search } },
            { serialNumber: { contains: search } }
          ]
        : undefined
    },
    orderBy: { deletedAt: sort === "deleted_asc" ? "asc" : "desc" }
  };
}

export function resolveAssetUploadDir(assetId: string) {
  return resolveAssetUploadDirFromRoot(assetId, path.resolve(process.cwd(), "uploads", "assets"));
}

export async function removeAssetUploadDir(assetId: string, uploadsRoot = path.resolve(process.cwd(), "uploads", "assets")) {
  const target = resolveAssetUploadDirFromRoot(assetId, uploadsRoot);
  if (!target) return;
  await rm(target, { recursive: true, force: true }).catch(() => undefined);
}

export async function permanentlyDeleteAsset(id: string) {
  const asset = await prisma.asset.findUnique({
    where: { id },
    select: { id: true, deletedAt: true }
  });

  if (!asset || !asset.deletedAt) {
    return { ok: false as const, status: 404 };
  }

  await prisma.asset.delete({ where: { id } });
  await removeAssetUploadDir(id);
  return { ok: true as const, status: 200 };
}

export async function restoreAssets(ids: string[]) {
  if (ids.length === 0) return { count: 0 };
  const result = await prisma.asset.updateMany({
    where: { id: { in: ids }, deletedAt: { not: null } },
    data: { deletedAt: null }
  });
  return { count: result.count };
}

function resolveAssetUploadDirFromRoot(assetId: string, uploadsRoot: string) {
  const root = path.resolve(uploadsRoot);
  const target = path.resolve(root, assetId);
  return target.startsWith(`${root}${path.sep}`) ? target : null;
}
