import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const allowedStatuses = new Set(["OPEN", "DONE", "IGNORED"]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const status = typeof body.status === "string" ? body.status : "";

  if (!allowedStatuses.has(status)) {
    return NextResponse.json({ error: "Invalid reminder status" }, { status: 400 });
  }

  const reminder = await prisma.reminder.update({
    where: { id },
    data: { status: status as "OPEN" | "DONE" | "IGNORED" }
  });

  return NextResponse.json(reminder);
}
