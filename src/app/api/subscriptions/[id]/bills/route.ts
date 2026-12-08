import { NextResponse } from "next/server";
import { SubscriptionService } from "@/lib/subscription-service";
import { mapSubscriptionError, readSubscriptionRequestBody } from "@/lib/subscription-errors";

function errorResponse(error: unknown) {
  const mapped = mapSubscriptionError(error);
  if (mapped.status === 500) console.error("新增订阅账单失败", error);
  return NextResponse.json(mapped.body, { status: mapped.status });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await readSubscriptionRequestBody(request);
    const updated = await SubscriptionService.addBill(id, body);
    return NextResponse.json(updated);
  } catch (error: unknown) {
    return errorResponse(error);
  }
}
