import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseReminderDate, reminderCreateSchema } from "@/lib/reminder-input";

const reminderInclude = { asset: { select: { id: true, name: true } } } as const;
const managedReminderTypes: Array<"CUSTOM" | "MAINTENANCE"> = ["CUSTOM", "MAINTENANCE"];

function validationError(error: { issues?: Array<{ message?: string }> }) {
  return NextResponse.json({ error: error.issues?.[0]?.message ?? "提醒内容格式不正确。" }, { status: 400 });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") ?? "OPEN";
  if (status !== "ALL" && !["OPEN", "DONE", "IGNORED"].includes(status)) {
    return NextResponse.json({ error: "提醒状态不正确。" }, { status: 400 });
  }

  const reminders = await prisma.reminder.findMany({
    where: {
      type: { in: managedReminderTypes },
      status: status === "ALL" ? undefined : status as "OPEN" | "DONE" | "IGNORED"
    },
    orderBy: [{ status: "asc" }, { date: "asc" }],
    include: reminderInclude
  });
  return NextResponse.json(reminders);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = reminderCreateSchema.safeParse(body);
  if (!parsed.success) return validationError(parsed.error);

  const date = parseReminderDate(parsed.data.date);
  if (!date) return NextResponse.json({ error: "请选择有效的提醒日期。" }, { status: 400 });

  if (parsed.data.assetId) {
    const asset = await prisma.asset.findFirst({
      where: { id: parsed.data.assetId, deletedAt: null },
      select: { id: true }
    });
    if (!asset) return NextResponse.json({ error: "关联资产不存在或已移入回收站。" }, { status: 400 });
  }

  const reminder = await prisma.reminder.create({
    data: {
      title: parsed.data.title,
      type: "CUSTOM",
      date,
      status: "OPEN",
      assetId: parsed.data.assetId ?? null
    },
    include: reminderInclude
  });
  return NextResponse.json(reminder, { status: 201 });
}
