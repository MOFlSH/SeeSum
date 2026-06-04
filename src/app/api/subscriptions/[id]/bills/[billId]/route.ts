import { NextResponse } from "next/server";
import { SubscriptionService } from "@/lib/subscription-service";

export async function PUT(request: Request, context: { params: Promise<{ id: string; billId: string }> }) {
  try {
    const { id, billId } = await context.params;
    const body = await request.json();
    const updated = await SubscriptionService.updateBill(id, billId, body);
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string; billId: string }> }) {
  try {
    const { id, billId } = await context.params;
    const updated = await SubscriptionService.deleteBill(id, billId);
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
