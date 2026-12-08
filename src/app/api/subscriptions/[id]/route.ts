import { NextResponse } from "next/server";
import { SubscriptionService } from "@/lib/subscription-service";
import {
  mapSubscriptionError,
  readSubscriptionRequestBody,
  SubscriptionNotFoundError
} from "@/lib/subscription-errors";

function errorResponse(error: unknown, operation: string) {
  const mapped = mapSubscriptionError(error);
  if (mapped.status === 500) console.error(`订阅${operation}失败`, error);
  return NextResponse.json(mapped.body, { status: mapped.status });
}

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const subscription = await SubscriptionService.getById(id);
    if (!subscription) {
      return errorResponse(new SubscriptionNotFoundError(), "读取");
    }
    return NextResponse.json(subscription);
  } catch (error: unknown) {
    return errorResponse(error, "读取");
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await readSubscriptionRequestBody(request);
    const updated = await SubscriptionService.update(id, body);
    return NextResponse.json(updated);
  } catch (error: unknown) {
    return errorResponse(error, "更新");
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await SubscriptionService.softDelete(id);
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return errorResponse(error, "删除");
  }
}
