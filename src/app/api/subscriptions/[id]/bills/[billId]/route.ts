import { NextResponse } from "next/server";
import { SubscriptionService } from "@/lib/subscription-service";
import { mapSubscriptionError, readSubscriptionRequestBody } from "@/lib/subscription-errors";

function errorResponse(error: unknown, operation: string) {
  const mapped = mapSubscriptionError(error);
  if (mapped.status === 500) console.error(`订阅账单${operation}失败`, error);
  return NextResponse.json(mapped.body, { status: mapped.status });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string; billId: string }> }) {
  try {
    const { id, billId } = await context.params;
    const body = await readSubscriptionRequestBody(request);
    const updated = await SubscriptionService.updateBill(id, billId, body);
    return NextResponse.json(updated);
  } catch (error: unknown) {
    return errorResponse(error, "更新");
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string; billId: string }> }) {
  try {
    const { id, billId } = await context.params;
    const updated = await SubscriptionService.deleteBill(id, billId);
    return NextResponse.json(updated);
  } catch (error: unknown) {
    return errorResponse(error, "删除");
  }
}
