import { NextResponse } from "next/server";
import { gameAddOnService } from "@/lib/games/add-on-service";
import { restoreAddOnSchema } from "@/lib/games/schemas";
import { toGameErrorResponse } from "@/lib/games/errors";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; ownershipId: string; addonId: string }> }
) {
  try {
    const { id, ownershipId, addonId } = await context.params;
    const body = await request.json();
    const addOn = await gameAddOnService.update(id, ownershipId, addonId, body);
    return NextResponse.json(addOn);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

export async function DELETE(
  _: Request,
  context: { params: Promise<{ id: string; ownershipId: string; addonId: string }> }
) {
  try {
    const { id, ownershipId, addonId } = await context.params;
    const addOn = await gameAddOnService.softDelete(id, ownershipId, addonId);
    return NextResponse.json(addOn);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}

/** 删除撤销只恢复该版本下的记录，不接受任意字段更新。 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; ownershipId: string; addonId: string }> }
) {
  try {
    const { id, ownershipId, addonId } = await context.params;
    restoreAddOnSchema.parse(await request.json());
    const addOn = await gameAddOnService.restore(id, ownershipId, addonId);
    return NextResponse.json(addOn);
  } catch (error) {
    return toGameErrorResponse(error);
  }
}
