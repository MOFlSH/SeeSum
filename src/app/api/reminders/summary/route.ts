import { loadGameAddOnExpiryFacts } from "@/lib/games/add-on-expiry";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildReminderCenterItems } from "@/lib/reminder-center";

export async function GET() {
  const [gameAddOns, assets, reminders] = await Promise.all([
    loadGameAddOnExpiryFacts(),
    prisma.asset.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        isSubscription: true,
        status: true,
        price: true,
        billingCycle: true,
        nextRenewalDate: true,
        // 权益到期事项与提醒中心共用同一套规则，缺这一列会让侧栏数量偏少。
        serviceExpiresAt: true,
        renewalMode: true,
        renewalPrice: true,
        subscriptionBills: { where: { status: "upcoming" }, orderBy: { billDate: "asc" }, take: 1, select: { billDate: true, amount: true, status: true } },
        autoRenew: true,
        purchaseDate: true,
        warrantyExpireDate: true,
        subStatus: true
      }
    }),
    prisma.reminder.findMany({
      where: {
        status: "OPEN",
        type: { notIn: ["SUBSCRIPTION_RENEWAL", "WARRANTY_EXPIRY"] }
      },
      orderBy: { date: "asc" },
      include: { asset: { select: { id: true, name: true } } }
    })
  ]);

  return NextResponse.json({ items: buildReminderCenterItems({ assets, reminders, gameAddOns }) });
}
