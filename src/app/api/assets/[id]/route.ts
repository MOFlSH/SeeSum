import { SubscriptionService } from "@/lib/subscription-service";
import { mapSubscriptionError } from "@/lib/subscription-errors";
import { NextResponse } from "next/server";
import { AssetService, AssetWriteError, assetDetailInclude, parseAssetBody } from "@/lib/asset-service";
import { assetWriteResponse, assetWriteErrorResponse, readAssetWriteBody } from "@/lib/asset-route";
import { prisma } from "@/lib/prisma";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const asset = await prisma.asset.findUnique({ where: { id }, include: assetDetailInclude });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  return NextResponse.json(asset);
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const body = parseAssetBody(await readAssetWriteBody(request));
    const current = await prisma.asset.findFirst({ where: { id, deletedAt: null }, select: { isSubscription: true } });
    if (!current) throw new AssetWriteError("资产不存在或已移入回收站");
    if (body.isSubscription !== undefined && body.isSubscription !== current.isSubscription) throw new AssetWriteError("不能通过编辑切换资产类型", 400);
    if (current.isSubscription) {
      try {
        return NextResponse.json(await SubscriptionService.update(id, { ...body,
          startDate: body.startDate ?? body.purchaseDate,
          provider: body.provider ?? body.purchaseChannel,
          status: body.subStatus ?? (body.status === "ACTIVE" ? "active" : body.status === "RETIRED" ? "expired" : body.status)
        }));
      } catch (error) {
        const mapped = mapSubscriptionError(error);
        return NextResponse.json(mapped.body, { status: mapped.status });
      }
    }
    return NextResponse.json(await AssetService.update(id, body));
  } catch (error) {
    return assetWriteErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return assetWriteResponse(async () => AssetService.patch(id, await readAssetWriteBody(request)));
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  await prisma.asset.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
