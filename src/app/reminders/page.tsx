import { loadGameAddOnExpiryFacts } from "@/lib/games/add-on-expiry";
import { ReminderCenterList } from "@/components/reminder-center-list";
import { prisma } from "@/lib/prisma";
import { buildReminderCenterItems } from "@/lib/reminder-center";
import type { ReminderAssetOption, ReminderManagementRecord, ReminderStatus } from "@/lib/reminder-types";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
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
      where: { type: { notIn: ["SUBSCRIPTION_RENEWAL", "WARRANTY_EXPIRY"] } },
      orderBy: { date: "asc" },
      include: { asset: { select: { id: true, name: true } } }
    })
  ]);
  const items = buildReminderCenterItems({ assets, reminders, gameAddOns });
  const reminderAssets: ReminderAssetOption[] = assets.map((asset) => ({ id: asset.id, name: asset.name }));
  const managementReminders: ReminderManagementRecord[] = reminders.map((reminder) => ({
    id: reminder.id,
    title: reminder.title,
    date: reminder.date.toISOString(),
    status: reminder.status as ReminderStatus,
    assetId: reminder.assetId,
    asset: reminder.asset
  }));

  return (
    <section>
      <div className="page-head">
        <div><div className="eyebrow">软件内提醒</div><h1>提醒中心</h1><p>续费、保修、维护和自定义提醒集中处理。</p></div>
      </div>

      <ReminderCenterList items={items} reminders={managementReminders} assets={reminderAssets} />
    </section>
  );
}
