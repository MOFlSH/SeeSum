import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSystemReminderType } from "@/lib/reminder-center";
import { parseReminderDate, reminderUpdateSchema } from "@/lib/reminder-input";

const reminderInclude = { asset: { select: { id: true, name: true } } } as const;

function validationError(error: { issues?: Array<{ message?: string }> }) {
  return NextResponse.json({ error: error.issues?.[0]?.message ?? "提醒内容格式不正确。" }, { status: 400 });
}

async function findManagedReminder(id: string) {
  const reminder = await prisma.reminder.findUnique({
    where: { id },
    select: { id: true, type: true }
  });
  if (!reminder) return { response: NextResponse.json({ error: "提醒不存在。" }, { status: 404 }) };
  if (isSystemReminderType(reminder.type)) {
    return { response: NextResponse.json({ error: "系统提醒由系统维护，不能手动修改。" }, { status: 403 }) };
  }
  return { reminder };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await findManagedReminder(id);
  if (result.response) return result.response;

  const reminder = await prisma.reminder.findUnique({ where: { id }, include: reminderInclude });
  return NextResponse.json(reminder);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = reminderUpdateSchema.safeParse(body);
  if (!parsed.success) return validationError(parsed.error);

  const result = await findManagedReminder(id);
  if (result.response) return result.response;

  const data: {
    title?: string;
    date?: Date;
    status?: "OPEN" | "DONE" | "IGNORED";
    assetId?: string | null;
  } = {};
  if (parsed.data.title !== undefined) data.title = parsed.data.title;
  if (parsed.data.date !== undefined) {
    const date = parseReminderDate(parsed.data.date);
    if (!date) return NextResponse.json({ error: "请选择有效的提醒日期。" }, { status: 400 });
    data.date = date;
  }
  if (parsed.data.status !== undefined) data.status = parsed.data.status;
  if (parsed.data.assetId !== undefined) data.assetId = parsed.data.assetId;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "没有可更新的提醒内容。" }, { status: 400 });
  }

  if (data.assetId) {
    const asset = await prisma.asset.findFirst({
      where: { id: data.assetId, deletedAt: null },
      select: { id: true }
    });
    if (!asset) return NextResponse.json({ error: "关联资产不存在或已移入回收站。" }, { status: 400 });
  }

  const reminder = await prisma.reminder.update({
    where: { id },
    data,
    include: reminderInclude
  });

  return NextResponse.json(reminder);
}
