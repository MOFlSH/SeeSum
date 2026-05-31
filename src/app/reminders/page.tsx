import { Icon } from "@/components/icon";
import { prisma } from "@/lib/prisma";
import { dateText, reminderTypeLabel } from "@/lib/format";

export default async function RemindersPage() {
  const reminders = await prisma.reminder.findMany({ orderBy: { date: "asc" }, include: { asset: true } });
  return (
    <section>
      <div className="page-head">
        <div><div className="eyebrow">软件内提醒</div><h1>提醒中心</h1><p>续费、保修、维护和自定义提醒集中处理。</p></div>
      </div>
      <div className="card">
        <table className="table">
          <thead><tr><th>提醒标题</th><th>关联资产</th><th>类型</th><th>提醒日期</th><th>状态</th></tr></thead>
          <tbody>
            {reminders.map((item) => <tr key={item.id}><td><Icon name="notification-3" size="card" /> {item.title}</td><td>{item.asset?.name ?? "-"}</td><td>{reminderTypeLabel[item.type]}</td><td>{dateText(item.date)}</td><td><span className="pill">{item.status === "OPEN" ? "未处理" : item.status === "DONE" ? "已完成" : "已忽略"}</span></td></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}
