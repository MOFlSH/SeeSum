import { ReminderCenterList } from "@/components/reminder-center-list";
import { prisma } from "@/lib/prisma";
import { buildReminderCenterItems } from "@/lib/reminder-center";

export default async function RemindersPage() {
  const [assets, reminders] = await Promise.all([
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
        warrantyExpireDate: true,
        subStatus: true
      }
    }),
    prisma.reminder.findMany({
      where: { status: "OPEN" },
      orderBy: { date: "asc" },
      include: { asset: { select: { id: true, name: true } } }
    })
  ]);
  const items = buildReminderCenterItems({ assets, reminders });
  const overdueCount = items.filter((item) => item.urgency === "overdue").length;
  const todayCount = items.filter((item) => item.urgency === "today").length;
  const upcomingCount = items.filter((item) => item.urgency === "upcoming").length;

  return (
    <section>
      <div className="page-head">
        <div><div className="eyebrow">软件内提醒</div><h1>提醒中心</h1><p>续费、保修、维护和自定义提醒集中处理。</p></div>
      </div>
      <div className="overview-bar-card reminder-overview-card">
        <div className="overview-bar-main">
          <div className="overview-bar-main-stat">
            <span className="overview-bar-label">待处理事项</span>
            <strong className="overview-bar-number">{items.length}<span className="overview-bar-unit"> 条</span></strong>
          </div>
          <div className="overview-bar-secondary">
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">已逾期</span>
              <strong className="overview-bar-value">{overdueCount} <span className="overview-bar-unit">条</span></strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">今天</span>
              <strong className="overview-bar-value">{todayCount} <span className="overview-bar-unit">条</span></strong>
            </div>
            <div className="overview-bar-stat-item">
              <span className="overview-bar-label">30 天内</span>
              <strong className="overview-bar-value">{upcomingCount} <span className="overview-bar-unit">条</span></strong>
            </div>
          </div>
        </div>
      </div>

      <ReminderCenterList items={items} />
    </section>
  );
}
