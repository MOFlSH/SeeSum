import { AssetService } from "@/lib/asset-service";
import { assetWriteResponse, readAssetWriteBody } from "@/lib/asset-route";

type Context = { params: Promise<{ id: string; addonId: string }> };

export async function PUT(request: Request, context: Context) {
  const { id, addonId } = await context.params;
  return assetWriteResponse(async () => AssetService.saveAddOn(id, await readAssetWriteBody(request), addonId));
}

export async function DELETE(_: Request, context: Context) {
  const { id, addonId } = await context.params;
  return assetWriteResponse(() => AssetService.deleteAddOn(id, addonId));
}
