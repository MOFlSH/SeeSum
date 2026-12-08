import { NextResponse } from "next/server";
import { AssetWriteError, mapAssetWriteError } from "./asset-service";

export async function readAssetWriteBody(request: Request): Promise<unknown> {
  try { return await request.json(); }
  catch { throw new AssetWriteError("请求体必须是有效 JSON", 400); }
}

export function assetWriteErrorResponse(error: unknown) {
  const mapped = mapAssetWriteError(error);
  return NextResponse.json(mapped.body, { status: mapped.status });
}

export async function assetWriteResponse(write: () => Promise<unknown>) {
  try { return NextResponse.json(await write()); }
  catch (error) {
    return assetWriteErrorResponse(error);
  }
}
