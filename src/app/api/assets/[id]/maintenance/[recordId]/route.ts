import { AssetService } from "@/lib/asset-service";
import { assetWriteResponse, readAssetWriteBody } from "@/lib/asset-route";

type Context = { params: Promise<{ id: string; recordId: string }> };

export async function PUT(request: Request, context: Context) {
  const { id, recordId } = await context.params;
  return assetWriteResponse(async () => AssetService.saveMaintenance(id, await readAssetWriteBody(request), recordId));
}

export async function DELETE(_: Request, context: Context) {
  const { id, recordId } = await context.params;
  return assetWriteResponse(() => AssetService.deleteMaintenance(id, recordId));
}
