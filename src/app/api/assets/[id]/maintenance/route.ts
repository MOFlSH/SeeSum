import { AssetService } from "@/lib/asset-service";
import { assetWriteResponse, readAssetWriteBody } from "@/lib/asset-route";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return assetWriteResponse(async () => AssetService.saveMaintenance(id, await readAssetWriteBody(request)));
}
